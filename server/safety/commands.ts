// What we do about reports, so that nobody types SQL into the live database. `run.ts` starts it, and
// docs/safety.md says when to use which. Each command says what it will do, and waits for a yes. What
// they do and say is in `server/src/safety-actions.ts`, which the owner's page shares.

import { commands, didNotWork, hasWorked, stepsOf } from "../src/safety-actions.ts";
import type { Step } from "../src/safety-actions.ts";
import {
	askedAgain,
	heldOf,
	holds,
	inDanger,
	subjectOf,
	tidy,
	waiting,
	withoutAccount,
} from "../src/safety-lists.ts";
import type { Row } from "../src/safety-lists.ts";

export const databases = {
	test: "b63a076c-76b6-44a3-a39d-26a33e82ad33",
	live: "b1394878-f347-4886-b7c2-0fd716cec4f5",
};

export type { Step };
export type Tools = {
	/** Runs these together in one database, and gives the rows of each. */
	query: (database: string, steps: Array<Step>) => Promise<Array<Array<Row>>>;
	ask: (question: string) => Promise<string>;
	print: (line: string) => void;
};

const usage = `Say which server, then what to do: npm run safety live reports

  reports                   shows what is waiting
  delete-comment REPORT     deletes a comment that was reported
  take-out REPORT           takes a visit or place to try out of the lists where it is a problem
  rename-list REPORT        gives a list that was reported a plain name
  make-private REPORT       closes a list that was reported to everyone but its owner
  remove-photo REPORT       deletes the profile photo of a person who was reported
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
	const results = await query(database, stepsOf(name, command, { id, more, via: "command" }));
	if (!hasWorked(command, results)) {
		print(didNotWork);
		return false;
	}
	print("Done.");
	return true;
}

function describeReport(row: Row) {
	const {
		id,
		reason,
		person_id,
		name,
		words,
		details,
		is_held,
		held_until,
		sent,
		about_them,
		stopped,
	} = row;
	const isUrgent = reason === inDanger;
	const { what, actions, isGone } = subjectOf(row);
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
	const {
		id,
		reason,
		is_unseen,
		person_id,
		entry_id,
		comment_id,
		kept,
		place,
		dishes,
		photos,
		hidden,
	} = row;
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
		...((reason === inDanger || is_unseen) && names.length > 0
			? [`  Photos: ${names.length}, kept with the report`]
			: names.map((name) => `  Photo:  people/${person_id}/reports/${id}/${tidy(name)}`)),
		...(hidden
			? [
					`  Hidden: ${hidden} more ${hidden === 1 ? "photo" : "photos"} of it, which others didn’t see. To hold a report takes them too`,
				]
			: []),
	];
}

type After = { sql: string; describe: (row: Row) => string };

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
		sql: holds,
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
		sql: heldOf,
		none: "Nothing is held of that report.",
		describe: ({ what, body }) => `${tidy(what)}: ${tidy(body)}`,
	},
	photos: {
		sql: askedAgain,
		none: "Nobody is waiting for us to look again.",
		describe: ({ id, person_id, name, said, asked, file, is_unseen, urgent }) =>
			[
				`A photo, asked about on ${asked} UTC`,
				`  From:   ${tidy(name)}, person ${person_id}`,
				urgent !== null
					? `  Photo:  don’t open it. Report ${urgent} says that a child may be in danger, so look at that first`
					: is_unseen
						? "  Photo:  don’t open it, because something of theirs is held"
						: `  Photo:  ${tidy(file)}`,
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
