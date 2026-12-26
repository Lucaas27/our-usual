// What we do about reports, so that nobody types SQL into the live database. `run.ts` starts it, and
// docs/safety.md says when to use which. Each command says what it will do, and waits for a yes.

import { hiddenPhotos, holdSteps, isByItself } from "../src/hold.ts";

export const databases = {
	test: "b63a076c-76b6-44a3-a39d-26a33e82ad33",
	live: "b1394878-f347-4886-b7c2-0fd716cec4f5",
};

export type Step = { sql: string; params?: Array<string> };
type Row = Record<string, string | number | null>;
export type Tools = {
	/** Runs these together in one database, and gives the rows of each. */
	query: (database: string, steps: Array<Step>) => Promise<Array<Array<Row>>>;
	ask: (question: string) => Promise<string>;
	print: (line: string) => void;
};

type Command = {
	/** What it needs after its name. */
	about: "report" | "held report" | "person" | "sign-in" | "photo" | "setting";
	/** What it needs after that, if anything. Its steps take that as ?2. */
	more?: { isGood: RegExp; wants: string };
	/** Finds what it is about, and names it in the words of `says`. */
	look: string;
	/** What it will do, or why it can't. */
	says: (found: Row) => { will: string } | { cannot: string };
	/** Each takes the ID once or more, as ?1. */
	steps: Array<string>;
	/** Gives a row if it worked, when what it is about may go while someone thinks about the answer. */
	proof?: string;
};

/** The reason that comes first. See `server/src/reports.ts`. */
const inDanger = "child_in_danger";
/** For a list whose own name can't stay. */
const newName = "List";

/** Every report of the same thing as report ?1. We only look at it once. */
const handle = `UPDATE reports SET handled_at = unixepoch() WHERE handled_at IS NULL
	AND person_id = (SELECT person_id FROM reports WHERE id = ?1)
	AND entry_id IS (SELECT entry_id FROM reports WHERE id = ?1)
	AND comment_id IS (SELECT comment_id FROM reports WHERE id = ?1)
	AND (entry_id IS NOT NULL OR list_id IS (SELECT list_id FROM reports WHERE id = ?1))`;

/** The list whose name report ?1 is about. */
const itsList = `(id, owner_id) = (SELECT list_id, person_id FROM reports WHERE id = ?1
	AND entry_id IS NULL)`;

/** Where the visit in report ?1 is: the list it was reported in, and any other that is public. */
const itsPlaces = `(person_id, entry_id) = (SELECT person_id, entry_id FROM reports WHERE id = ?1
		AND comment_id IS NULL)
	AND taken_out = 0 AND list_id IN (SELECT list_id FROM reports WHERE id = ?1
		UNION SELECT id FROM lists WHERE audience = 'public')`;

/** Whether report `reports.id` is held by hand, and until when the server holds it by itself. */
const howHeld = `EXISTS (SELECT 1 FROM held_reports AS held WHERE held.id = reports.id
		AND NOT ${isByItself}) AS is_held,
	(SELECT date(until, 'unixepoch') FROM held_reports AS held WHERE held.id = reports.id
		AND ${isByItself} AND until > unixepoch()) AS held_until`;

const reported = `SELECT reports.*, people.name,
	(SELECT count(*) FROM list_comments WHERE id = reports.comment_id
		AND author_id = reports.person_id) AS comments,
	(SELECT count(*) FROM list_entries WHERE ${itsPlaces}) AS lists,
	(SELECT name FROM lists WHERE ${itsList}) AS list_name,
	(SELECT audience FROM lists WHERE ${itsList}) AS audience,
	${howHeld}
	FROM reports JOIN people ON people.id = person_id WHERE reports.id = ?1`;

/** Report ?1, or what is still held of it when the account is gone and has taken the report along. */
const toHold = `SELECT reports.kept, reports.entry_id, reports.comment_id, reports.id IS NULL AS is_gone,
	coalesce(people.name, (SELECT body ->> '$.name' FROM held_things
		WHERE report_id = ?1 AND what = 'account')) AS name,
	held.id IS NOT NULL AND NOT ${isByItself} AS is_held, held.id IS NOT NULL AS has_copy,
	held.sent_at IS NULL AND held.until <= unixepoch() AS is_over
	FROM (SELECT ?1 AS id) AS asked LEFT JOIN reports USING (id)
	LEFT JOIN held_reports AS held ON held.id = asked.id
	LEFT JOIN people ON people.id = reports.person_id
	WHERE reports.id IS NOT NULL OR held.id IS NOT NULL`;

const someone = `SELECT people.name, suspensions.for_good,
	(SELECT count(*) FROM lists WHERE owner_id = people.id AND audience <> 'me') AS lists
	FROM people LEFT JOIN suspensions ON suspensions.person_id = people.id WHERE people.id = ?1`;

const whatStops = ({ name, lists }: Row) =>
	`Nobody else sees what ${tidy(name)} shares, and they see nothing of others. ${lists === 1 ? "1 list" : `${lists} lists`} of theirs ${lists === 1 ? "closes" : "close"} to everyone else. They keep their diary, and the app tells them.`;

/** Said before anything that closes a report, because its copy goes soon after. */
const holdFirst = ({ reason, is_held, held_until }: Row) =>
	reason === inDanger && !is_held
		? ` It was sent because a child may be in danger, and ${held_until === null ? "it isn’t held" : `it is only held until ${held_until}`}. If this may be the sexual abuse of a child, stop here and use hold first.`
		: "";

const heldOne = `SELECT *, ${isByItself} AS is_short, date(sent_at, 'unixepoch') AS sent,
	date(until, 'unixepoch') AS goes FROM held_reports AS held WHERE id = ?1`;

const notAList = { cannot: "That report isn’t about a list, or the list is gone." };

/** The first open report that a child may be in danger, about the author of a photo. */
const urgentAbout = `(SELECT reports.id FROM reports WHERE reports.person_id = photo_checks.person_id
	AND reason = '${inDanger}' AND handled_at IS NULL ORDER BY created_at LIMIT 1) AS urgent`;

const flagged = `SELECT people.name, photo_checks.state, ${urgentAbout} FROM photo_checks
	JOIN people ON people.id = person_id WHERE photo_checks.id = ?1`;
const notFlagged = { cannot: "That photo isn’t hidden by a check any more." };

const commands: Record<string, Command> = {
	"delete-comment": {
		about: "report",
		look: reported,
		says: ({ comment_id, comments, name, words, ...rest }) =>
			comment_id === null
				? { cannot: "That report isn’t about a comment." }
				: comments === 0
					? { cannot: "That comment is gone already. Close the report instead." }
					: {
							will: `Deletes this comment of ${tidy(name)}’s, for good: “${tidy(words)}”. The report is closed.${holdFirst(rest)}`,
						},
		steps: [
			`DELETE FROM list_comments WHERE (id, author_id) =
				(SELECT comment_id, person_id FROM reports WHERE id = ?1)`,
			handle,
		],
	},
	"take-out": {
		about: "report",
		look: reported,
		says: ({ entry_id, comment_id, lists, name, ...rest }) =>
			entry_id === null || comment_id !== null
				? { cannot: "That report isn’t about a visit or a place to try." }
				: lists === 0
					? { cannot: "That isn’t in the list any more. Close the report instead." }
					: {
							will: `Takes this of ${tidy(name)}’s out of ${lists === 1 ? "1 list" : `${lists} lists`}, for good, with what was said about it. That is the list it was reported in, and any other that is public. It stays in their diary. The report is closed.${holdFirst(rest)}`,
						},
		steps: [`UPDATE list_entries SET taken_out = 1 WHERE ${itsPlaces}`, handle],
	},
	close: {
		about: "report",
		look: reported,
		says: ({ handled_at, name, ...rest }) =>
			handled_at === null
				? {
						will: `Closes every report of this, and changes nothing else of ${tidy(name)}’s. Photos that were hidden because of them show again.${holdFirst(rest)}`,
					}
				: { cannot: "That report is closed already." },
		steps: [handle],
	},
	"rename-list": {
		about: "report",
		look: reported,
		says: ({ list_name, name, ...rest }) =>
			list_name === null
				? notAList
				: {
						will: `Changes the name of ${tidy(name)}’s list “${tidy(list_name)}” to “${newName}”. They can change it again. The report is closed.${holdFirst(rest)}`,
					},
		steps: [`UPDATE lists SET name = '${newName}' WHERE ${itsList}`, handle],
	},
	"make-private": {
		about: "report",
		look: reported,
		says: ({ list_name, audience, name, ...rest }) =>
			list_name === null
				? notAList
				: audience === "me"
					? { cannot: "Only its owner can see that list already. Close the report instead." }
					: {
							will: `Makes ${tidy(name)}’s list “${tidy(list_name)}” “Only me”, so nobody else can open it, and stops its unused links. They can share it again. The report is closed.${holdFirst(rest)}`,
						},
		// The same as when its owner does it, in `server/src/lists.ts`.
		steps: [
			`DELETE FROM list_links WHERE list_id = (SELECT id FROM lists WHERE ${itsList})`,
			`UPDATE list_people SET shown = NULL
				WHERE list_id = (SELECT id FROM lists WHERE ${itsList})`,
			`UPDATE lists SET audience = 'me' WHERE ${itsList}`,
			handle,
		],
	},
	hold: {
		about: "report",
		look: toHold,
		says: ({ is_held, is_over, is_gone, has_copy, name, kept, entry_id, comment_id }) =>
			is_held
				? {
						cannot: is_over
							? "You released that report, and what was held is being deleted. Try again tomorrow."
							: "That report is held already.",
					}
				: is_gone
					? {
							will: `Keeps what is held of this report of ${tidy(name)} for a year. The account is gone, so this is all there is.`,
						}
					: {
							will: `Keeps this report for a year, with what it is about, ${tidy(name)}’s account and what they did in the two weeks before. It stays if the report is closed, or the account is deleted. Nobody can see it in the app.${
								kept === null && !has_copy && entry_id !== null && comment_id === null
									? " The first copy of the visit is gone, so this takes what is there now."
									: ""
							}`,
						},
		steps: holdSteps,
		proof: `SELECT 1 FROM held_reports AS held WHERE id = ?1 AND NOT ${isByItself}`,
	},
	sent: {
		about: "held report",
		more: { isGood: /^[\w./:#-]{1,100}$/, wants: "the reference on the receipt" },
		look: heldOne,
		says: ({ sent, is_short, goes }) => ({
			will:
				sent === null
					? `${is_short ? `It was only held by itself until ${goes}, so this first does what hold does. ` : ""}Writes down that you sent this report today, under that reference. What is held goes a year from now, and the reference after five.`
					: `Changes the reference of the report you sent on ${sent}. The dates stay the same.`,
		}),
		// Holding changes nothing if that is done, and forgetting it could lose what we have to keep.
		steps: [
			...holdSteps,
			`UPDATE held_reports SET reference = ?2,
				until = iif(sent_at IS NULL, unixepoch('now', '+1 year'), until),
				sent_at = coalesce(sent_at, unixepoch()) WHERE id = ?1`,
		],
		proof: "SELECT 1 FROM held_reports WHERE id = ?1 AND sent_at IS NOT NULL",
	},
	release: {
		about: "held report",
		look: heldOne,
		says: ({ sent, goes }) =>
			sent === null
				? {
						will: "Stops holding this report, because it didn’t have to be sent to anyone. What was held is deleted within a day, for good.",
					}
				: {
						cannot: `That report was sent on ${sent}, so the law asks us to keep it for a year. It goes by itself on ${goes}.`,
					},
		steps: ["UPDATE held_reports SET until = unixepoch() WHERE id = ?1 AND sent_at IS NULL"],
	},
	suspend: {
		about: "person",
		look: someone,
		says: (found) =>
			found.for_good === null
				? { will: `Suspends ${tidy(found.name)}. ${whatStops(found)} To undo it, use lift.` }
				: { cannot: `They are ${found.for_good ? "banned" : "suspended"} already.` },
		steps: [
			`INSERT INTO suspensions (person_id) SELECT id FROM people WHERE id = ?1
			ON CONFLICT DO NOTHING`,
		],
	},
	ban: {
		about: "person",
		look: someone,
		says: (found) =>
			found.for_good === 1
				? { cannot: "They are banned already." }
				: { will: `Bans ${tidy(found.name)}. ${whatStops(found)} To undo it, use lift.` },
		steps: [
			`INSERT INTO suspensions (person_id, for_good) SELECT id, 1 FROM people WHERE id = ?1
			ON CONFLICT DO UPDATE SET for_good = 1`,
		],
	},
	lift: {
		about: "person",
		look: someone,
		says: ({ name, for_good }) =>
			for_good === null
				? { cannot: "They aren’t suspended." }
				: {
						will: `Lets ${tidy(name)} share again. What they shared before comes back as it is in their diary now.`,
					},
		steps: ["DELETE FROM suspensions WHERE person_id = ?1"],
	},
	"show-photo": {
		about: "photo",
		look: flagged,
		says: ({ name, state, urgent }) =>
			state === "flagged"
				? {
						will: `${urgent === null ? "" : `Report ${urgent} about them says that a child may be in danger, and it is still open. Look at that first, and if this may be the sexual abuse of a child, stop here. `}Lets the people ${tidy(name)} shares with see this photo. Another picture in its place is checked again.`,
					}
				: notFlagged,
		steps: [
			"UPDATE photo_checks SET state = 'clear', asked_at = NULL WHERE id = ?1 AND state = 'flagged'",
		],
	},
	"keep-hidden": {
		about: "photo",
		look: flagged,
		says: ({ name, state }) =>
			state === "flagged"
				? {
						will: `Leaves this photo of ${tidy(name)}’s hidden, and takes it off the list. They can ask again.`,
					}
				: notFlagged,
		steps: ["UPDATE photo_checks SET asked_at = NULL WHERE id = ?1 AND state = 'flagged'"],
	},
	"check-photos": {
		about: "setting",
		look: `SELECT ?1 AS wanted, EXISTS (SELECT 1 FROM photo_checking) AS is_on
			WHERE ?1 IN ('on', 'off')`,
		says: ({ wanted, is_on }) =>
			(wanted === "on") === Boolean(is_on)
				? { cannot: `Checking photos is ${tidy(wanted)} already.` }
				: wanted === "on"
					? {
							will: "Sends every photo that is shared from now on, and those shared before one by one, to Google to be checked. New ones stay hidden from others until then, and for as long as the server has no GOOGLE_VISION_KEY. The privacy page must say so first.",
						}
					: {
							will: "Stops checking photos. Others see at once those that still wait. What was flagged stays hidden, and show-photo still works.",
						},
		steps: [
			"INSERT INTO photo_checking (only) SELECT 1 WHERE ?1 = 'on' ON CONFLICT DO NOTHING",
			"DELETE FROM photo_checking WHERE ?1 = 'off'",
		],
	},
	"let-back": {
		about: "sign-in",
		look: "SELECT hash FROM banned_sign_ins WHERE hash = ?1",
		says: () => ({ will: "Lets this sign-in make a new account again. The old one stays gone." }),
		steps: ["DELETE FROM banned_sign_ins WHERE hash = ?1"],
	},
};

const usage = `Say which server, then what to do: npm run safety live reports

  reports                   shows what is waiting
  delete-comment REPORT     deletes a comment that was reported
  take-out REPORT           takes a visit or place to try out of the lists where it is a problem
  rename-list REPORT        gives a list that was reported a plain name
  make-private REPORT       closes a list that was reported to everyone but its owner
  close REPORT              says that we looked, and leaves it as it is
  hold REPORT               keeps what a report is about for a year, whatever happens to the account
  sent REPORT REFERENCE     says that you sent a held report to the authorities today
  release REPORT            stops holding one that you don’t have to send
  holds                     shows what is held
  held REPORT               shows all that is held of one, without its photos
  suspend PERSON            stops someone from sharing, until you lift it
  ban PERSON                the same, for good
  lift PERSON               undoes either
  photos                    shows the photos someone asked us to look at again
  show-photo PHOTO          lets others see one of those
  keep-hidden PHOTO         leaves it hidden
  check-photos on           starts checking shared photos, and off stops it
  banned                    shows the sign-ins of banned people who deleted their account
  let-back SIGN-IN          lets one of those make an account again`;

/** Does what was asked, and says whether it did. */
export async function run(
	[server = "", name = "", id = "", more = ""]: Array<string>,
	{ query, ask, print }: Tools,
) {
	const listing = Object.hasOwn(listings, name) ? listings[name] : undefined;
	const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
	if (
		(server !== "test" && server !== "live") ||
		!((listing && (id || !listing.about)) ?? (command && id))
	) {
		print(usage);
		return false;
	}
	const database = databases[server];
	if (listing) {
		const { after } = listing;
		const [rows = [], more = []] = await query(database, [
			{ sql: listing.sql, ...(listing.about && { params: [id] }) },
			...(after ? [{ sql: after.sql }] : []),
		]);
		const lines = [
			...(after ? more.map((row) => after.describe(row)) : []),
			...rows.map((row) => listing.describe(row)),
		];
		print(lines.join("\n\n") || listing.none);
		return true;
	}
	if (!command) {
		return false;
	}
	if (command.more && !command.more.isGood.test(more)) {
		print(`Add ${command.more.wants}, without spaces: ${name} ${id} …`);
		return false;
	}
	const [[found] = []] = await query(database, [{ sql: command.look, params: [id] }]);
	if (!found) {
		print(`There is no such ${command.about} on the ${server} server.`);
		return false;
	}
	const answer = command.says(found);
	if ("cannot" in answer) {
		print(answer.cannot);
		return false;
	}
	print(`On the ${server.toUpperCase()} server:\n${answer.will}`);
	if ((await ask("Type yes to go on: ")).trim() !== "yes") {
		print("Nothing was changed.");
		return false;
	}
	const results = await query(
		database,
		[...command.steps, ...(command.proof ? [command.proof] : [])].map((sql) => ({
			sql,
			params: sql.includes("?2") ? [id, more] : [id],
		})),
	);
	if (command.proof && !results.at(-1)?.length) {
		print("That didn’t work: it went in the meantime.");
		return false;
	}
	print("Done.");
	return true;
}

const waiting = `SELECT reports.*, people.name, datetime(reports.created_at, 'unixepoch') AS sent,
	(SELECT count(*) FROM reports AS other WHERE other.person_id = reports.person_id) AS about_them,
	(SELECT iif(for_good, ', banned', ', suspended') FROM suspensions
		WHERE person_id = reports.person_id) AS stopped,
	kept ->> '$.visit.place.name' AS place,
	(SELECT group_concat(value, ', ') FROM json_each(kept, '$.visit.dishes')) AS dishes,
	(SELECT group_concat(value, char(10)) FROM json_each(kept, '$.photos')) AS photos,
	(SELECT kind FROM diary WHERE person_id = reports.person_id AND id = reports.entry_id) AS kind,
	${hiddenPhotos} AS hidden, ${howHeld}
	FROM reports JOIN people ON people.id = person_id
	WHERE handled_at IS NULL ORDER BY reason <> '${inDanger}', reports.created_at, reports.id`;

function describeReport(row: Row) {
	const {
		id,
		reason,
		person_id,
		list_id,
		entry_id,
		comment_id,
		name,
		words,
		details,
		kind,
		is_held,
		held_until,
		sent,
		about_them,
		stopped,
		kept,
		place,
	} = row;
	const isUrgent = reason === inDanger;
	const [what, actions] =
		comment_id !== null
			? ["A comment", ["delete-comment"]]
			: entry_id !== null
				? [kind === "want" ? "A place to try" : "A visit", ["take-out"]]
				: list_id !== null
					? ["The name of a list", ["rename-list", "make-private"]]
					: ["A person", []];
	const isGone =
		comment_id !== null || (entry_id === null && list_id !== null)
			? words === null
			: entry_id !== null && kept !== null && place === null;
	return [
		`${isUrgent ? "FIRST: " : ""}${what}, reported as ${isUrgent ? "a child may be in danger" : tidy(reason)} on ${sent} UTC`,
		`  From:   ${tidy(name)}, person ${person_id}${stopped ?? ""}`,
		isGone
			? "  Gone:   it wasn’t in the list when the report arrived, or never was"
			: `  Said:   ${words === null ? "nothing they shared" : `“${tidy(words)}”`}`,
		...(details === null ? [] : [`  Added by whoever reported it: “${tidy(details)}”`]),
		...describeKept(row),
		`  Reports about this person so far: ${about_them}`,
		...(is_held
			? [`  Held:   yes. Once you have sent it: sent ${id} REFERENCE`]
			: isUrgent
				? [
						held_until === null
							? "  Held:   no, it isn’t held"
							: `  Held:   by itself, only until ${held_until}, even if the account is deleted`,
						"  If it may be the sexual abuse of a child, don’t open or copy any photo. In this order:",
						`          ban ${person_id}, then hold ${id}`,
					]
				: []),
		`  Next:   ${[...actions, "close"].map((action) => `${action} ${id}`).join(", or ")}`,
	].join("\n");
}

/** What the server copied when it was reported. Reports from before it did that have nothing. */
function describeKept(row: Row) {
	const { id, reason, person_id, entry_id, comment_id, kept, place, dishes, photos, hidden } = row;
	const names = photos === null ? [] : String(photos).split("\n");
	if (kept === null) {
		return comment_id === null && entry_id !== null
			? [`  Photos: people/${person_id}/visits/${entry_id}/ in the photos bucket`]
			: [];
	}
	return [
		...(place === null ? [] : [`  Place:  ${tidy(place)}`]),
		...(dishes === null ? [] : [`  Dishes: ${tidy(dishes)}`]),
		// No address, so that nobody opens one by habit.
		...(reason === inDanger && names.length > 0
			? [`  Photos: ${names.length}, kept with the report`]
			: names.map((name) => `  Photo:  people/${person_id}/reports/${id}/${tidy(name)}`)),
		...(hidden
			? [
					`  Hidden: ${hidden} more ${hidden === 1 ? "photo" : "photos"} of it, which others didn’t see. To hold a report takes them too`,
				]
			: []),
	];
}

/** Someone else wrote it, so nothing in it may steer the terminal. */
const tidy = (text: string | number | null) =>
	String(text ?? "someone without a name").replaceAll(/\p{C}+/gu, " ");

type After = { sql: string; describe: (row: Row) => string };

/** Urgent reports whose account was deleted before we looked, so that they don't go unseen. */
const withoutAccount = `SELECT id, date(until, 'unixepoch') AS goes FROM held_reports AS held
	WHERE ${isByItself} AND until > unixepoch() AND NOT EXISTS (SELECT 1 FROM reports WHERE id = held.id)
	ORDER BY held_at, id`;
const describeWithoutAccount = ({ id, goes }: Row) =>
	[
		"FIRST: Reported as a child may be in danger. The account is gone",
		`  Held:   by itself, only until ${goes}. To see it: held ${id}`,
		`  Next:   hold ${id}, if it may be the sexual abuse of a child, or release ${id}`,
	].join("\n");

const listings: Record<
	string,
	/** One with `about` needs the ID of that, as ?1. */
	| { sql: string; about?: "report"; none: string; describe: (row: Row) => string; after?: After }
	| undefined
> = {
	reports: {
		sql: waiting,
		none: "Nothing is waiting.",
		describe: describeReport,
		after: { sql: withoutAccount, describe: describeWithoutAccount },
	},
	holds: {
		sql: `SELECT id, date(held_at, 'unixepoch') AS held, date(until, 'unixepoch') AS goes, reference,
			${isByItself} AS is_short, until <= unixepoch() AS is_over, date(sent_at, 'unixepoch') AS sent, date(sent_at, 'unixepoch', '+5 years') AS ends, person_id,
			(SELECT body ->> '$.name' FROM held_things WHERE report_id = held.id
				AND what = 'account') AS name,
			(SELECT count(*) FROM held_files WHERE report_id = held.id AND state = 'waiting') AS waiting
			FROM held_reports AS held ORDER BY held_at, id`,
		none: "Nothing is held.",
		describe: ({
			id,
			held,
			goes,
			reference,
			sent,
			ends,
			person_id,
			name,
			waiting,
			is_short,
			is_over,
		}) =>
			[
				`Report ${id}`,
				person_id === null
					? "  Only its reference is left"
					: `  About:  ${tidy(name)}, person ${person_id}\n  Held:   ${is_short ? "by itself, " : ""}from ${held} to ${goes}`,
				...(waiting ? [`  Photos: ${waiting} still to copy, within a day`] : []),
				is_over && sent === null
					? "  Over:   it is deleted within a day"
					: is_short
						? `  Next:   hold ${id}, to keep it for a year with the two weeks before, or release ${id}`
						: sent === null
							? `  Sent:   not yet. Then: sent ${id} REFERENCE. If you don’t have to: release ${id}`
							: `  Sent:   on ${sent}, as ${tidy(reference)}. The reference goes on ${ends}`,
			].join("\n"),
	},
	held: {
		about: "report",
		sql: `SELECT what, body FROM (SELECT rowid AS nth, what, body FROM held_things WHERE report_id = ?1
			UNION ALL SELECT 1 << 60, 'photo', json_object('name', name, 'state', state) FROM held_files
				WHERE report_id = ?1) ORDER BY nth, body`,
		none: "Nothing is held of that report.",
		describe: ({ what, body }) => `${tidy(what)}: ${tidy(body)}`,
	},
	photos: {
		sql: `SELECT photo_checks.id, person_id, people.name, said, ${urgentAbout},
				datetime(asked_at, 'unixepoch') AS asked,
				iif(visit_id = '', photo_checks.photo,
					'people/' || person_id || '/visits/' || visit_id || '/' || photo_checks.photo) AS file
			FROM photo_checks JOIN people ON people.id = person_id
			WHERE asked_at IS NOT NULL AND state = 'flagged' ORDER BY asked_at, photo_checks.id`,
		none: "Nobody is waiting for us to look again.",
		describe: ({ id, person_id, name, said, asked, file, urgent }) =>
			[
				`A photo, asked about on ${asked} UTC`,
				`  From:   ${tidy(name)}, person ${person_id}`,
				urgent === null
					? `  Photo:  ${tidy(file)}`
					: `  Photo:  don’t open it. Report ${urgent} says that a child may be in danger, so look at that first`,
				`  Answer: ${tidy(said)}`,
				`  Next:   show-photo ${id}, or keep-hidden ${id}`,
			].join("\n"),
	},
	banned: {
		sql: `SELECT hash, datetime(created_at, 'unixepoch') AS since FROM banned_sign_ins
			ORDER BY created_at`,
		none: "There are none.",
		describe: ({ hash, since }) => `Deleted their account on ${since} UTC\n  let-back ${hash}`,
	},
};
