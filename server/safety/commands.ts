// What we do about reports, so that nobody types SQL into the live database. `run.ts` starts it, and
// docs/safety.md says when to use which. Each command says what it will do, and waits for a yes.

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
	about: "report";
	/** Finds what it is about, and names it in the words of `says`. */
	look: string;
	/** What it will do, or why it can't. */
	says: (found: Row) => { will: string } | { cannot: string };
	/** Each takes the ID once or more, as ?1. */
	steps: Array<string>;
};

/** Every report of the same thing as report ?1. We only look at it once. */
const handle = `UPDATE reports SET handled_at = unixepoch() WHERE handled_at IS NULL
	AND person_id = (SELECT person_id FROM reports WHERE id = ?1)
	AND entry_id IS (SELECT entry_id FROM reports WHERE id = ?1)
	AND comment_id IS (SELECT comment_id FROM reports WHERE id = ?1)`;

/** Where the visit in report ?1 is: the list it was reported in, and any other that is public. */
const itsPlaces = `(person_id, entry_id) = (SELECT person_id, entry_id FROM reports WHERE id = ?1
		AND comment_id IS NULL)
	AND taken_out = 0 AND list_id IN (SELECT list_id FROM reports WHERE id = ?1
		UNION SELECT id FROM lists WHERE audience = 'public')`;

const reported = `SELECT reports.*, people.name,
	(SELECT count(*) FROM list_comments WHERE id = reports.comment_id) AS comments,
	(SELECT count(*) FROM list_entries WHERE ${itsPlaces}) AS lists
	FROM reports JOIN people ON people.id = person_id WHERE reports.id = ?1`;

const commands: Record<string, Command> = {
	"delete-comment": {
		about: "report",
		look: reported,
		says: ({ comment_id, comments, name, words }) =>
			comment_id === null
				? { cannot: "That report isn’t about a comment." }
				: comments === 0
					? { cannot: "That comment is gone already. Close the report instead." }
					: {
							will: `Deletes this comment of ${tidy(name)}’s, for good: “${tidy(words)}”. The report is closed.`,
						},
		steps: [
			"DELETE FROM list_comments WHERE id = (SELECT comment_id FROM reports WHERE id = ?1)",
			handle,
		],
	},
	"take-out": {
		about: "report",
		look: reported,
		says: ({ entry_id, comment_id, lists, name }) =>
			entry_id === null || comment_id !== null
				? { cannot: "That report isn’t about a visit." }
				: lists === 0
					? { cannot: "That visit isn’t in the list any more. Close the report instead." }
					: {
							will: `Takes this visit of ${tidy(name)}’s out of ${lists === 1 ? "1 list" : `${lists} lists`}, for good, with what was said about it. That is the list it was reported in, and any other that is public. It stays in their diary. The report is closed.`,
						},
		steps: [`UPDATE list_entries SET taken_out = 1 WHERE ${itsPlaces}`, handle],
	},
	close: {
		about: "report",
		look: reported,
		says: ({ handled_at, name }) =>
			handled_at === null
				? {
						will: `Closes every report of this, and changes nothing else of ${tidy(name)}’s. Photos that were hidden because of them show again.`,
					}
				: { cannot: "That report is closed already." },
		steps: [handle],
	},
};

const usage = `Say which server, then what to do: npm run safety live reports

  reports                   shows what is waiting
  delete-comment REPORT     deletes a comment that was reported
  take-out REPORT           takes a visit out of the lists where it is a problem
  close REPORT              says that we looked, and leaves it as it is`;

/** Does what was asked, and says whether it did. */
export async function run(
	[server = "", name = "", id = ""]: Array<string>,
	{ query, ask, print }: Tools,
) {
	const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
	if ((server !== "test" && server !== "live") || (name !== "reports" && !(command && id))) {
		print(usage);
		return false;
	}
	const database = databases[server];
	if (!command) {
		const [rows = []] = await query(database, [{ sql: waiting }]);
		print(rows.length === 0 ? "Nothing is waiting." : rows.map(describe).join("\n\n"));
		return true;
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
	await query(
		database,
		command.steps.map((sql) => ({ sql, params: [id] })),
	);
	print("Done.");
	return true;
}

const waiting = `SELECT reports.*, people.name, datetime(reports.created_at, 'unixepoch') AS sent,
	(SELECT count(*) FROM reports AS other WHERE other.person_id = reports.person_id) AS about_them
	FROM reports JOIN people ON people.id = person_id
	WHERE handled_at IS NULL ORDER BY reports.created_at, reports.id`;

function describe(row: Row) {
	const { id, reason, person_id, entry_id, comment_id, name, words, sent, about_them } = row;
	const [what, action] =
		comment_id !== null
			? ["A comment", "delete-comment"]
			: entry_id !== null
				? ["A visit", "take-out"]
				: ["A person", undefined];
	return [
		`${what}, reported as ${tidy(reason)} on ${sent} UTC`,
		`  From:   ${tidy(name)}, person ${person_id}`,
		`  Said:   ${words === null ? "nothing they shared" : `“${tidy(words)}”`}`,
		...(comment_id === null && entry_id !== null
			? [`  Photos: people/${person_id}/visits/${entry_id}/ in the photos bucket`]
			: []),
		`  Reports about this person so far: ${about_them}`,
		`  Next:   ${action ? `${action} ${id}, or ` : ""}close ${id}`,
	].join("\n");
}

/** Someone else wrote it, so nothing in it may steer the terminal. */
const tidy = (text: string | number | null) =>
	String(text ?? "someone without a name").replaceAll(/\p{C}+/gu, " ");
