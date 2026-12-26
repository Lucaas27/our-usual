// What waits for us and what is held, for the commands in `server/safety/` and the owner's page alike.

import { hiddenPhotos, isByItself } from "./hold.ts";

export type Row = Record<string, string | number | null>;

/** The reason that comes first. See `reports.ts`. */
export const inDanger = "child_in_danger";

/** Someone else wrote it, so nothing in it may steer the terminal. */
export const tidy = (text: string | number | null) =>
	String(text ?? "someone without a name").replaceAll(/\p{C}+/gu, " ");

/** Whether report `reports.id` is held by hand, and until when the server holds it by itself. */
export const howHeld = `EXISTS (SELECT 1 FROM held_reports AS held WHERE held.id = reports.id
		AND NOT ${isByItself}) AS is_held,
	(SELECT date(until, 'unixepoch') FROM held_reports AS held WHERE held.id = reports.id
		AND ${isByItself} AND until > unixepoch()) AS held_until`;

/**
 * Whether nobody may be offered a photo of `who`, whichever report it came with: someone said that a
 * child may be in danger and we haven't closed that, or something of theirs is held. Name the table in
 * `who`, or it would be read as a column of the tables here.
 */
const mayNotBeSeen = (who: string) => `(EXISTS (SELECT 1 FROM reports AS grave
		WHERE grave.person_id = ${who} AND grave.reason = '${inDanger}' AND grave.handled_at IS NULL)
	OR EXISTS (SELECT 1 FROM held_reports AS grave
		WHERE grave.person_id = ${who} AND grave.until > unixepoch()))`;

/** The first open report that a child may be in danger, about the author of a photo in `photo_checks`. */
export const urgentAbout = `(SELECT reports.id FROM reports WHERE reports.person_id = photo_checks.person_id
	AND reason = '${inDanger}' AND handled_at IS NULL ORDER BY created_at LIMIT 1) AS urgent`;

/** What we need to know of each report, for those that match `which`. The urgent ones come first. */
export const reportsThat = (
	which: string,
) => `SELECT reports.*, people.name, datetime(reports.created_at, 'unixepoch') AS sent,
	(SELECT count(*) FROM reports AS other WHERE other.person_id = reports.person_id) AS about_them,
	(SELECT iif(for_good, ', banned', ', suspended') FROM suspensions
		WHERE person_id = reports.person_id) AS stopped,
	kept ->> '$.visit.place.name' AS place,
	(SELECT group_concat(value, ', ') FROM json_each(kept, '$.visit.dishes')) AS dishes,
	(SELECT group_concat(value, char(10)) FROM json_each(kept, '$.photos')) AS photos,
	(SELECT kind FROM diary WHERE person_id = reports.person_id AND id = reports.entry_id) AS kind,
	${mayNotBeSeen("reports.person_id")} AS is_unseen,
	${hiddenPhotos} AS hidden,
	${howHeld}
	FROM reports JOIN people ON people.id = person_id
	WHERE ${which} ORDER BY reason <> '${inDanger}', reports.created_at, reports.id`;

export const waiting = reportsThat("handled_at IS NULL");

/** What a report is about, what we can do about that, and whether it was gone when the report came. */
export function subjectOf({ comment_id, entry_id, list_id, kind, words, kept, place }: Row) {
	const [what, actions]: [string, Array<string>] =
		comment_id !== null
			? ["A comment", ["delete-comment"]]
			: entry_id !== null
				? [kind === "want" ? "A place to try" : "A visit", ["take-out"]]
				: list_id !== null
					? ["The name of a list", ["rename-list", "make-private"]]
					: ["A person", ["remove-photo"]];
	const isGone =
		comment_id !== null || (entry_id === null && list_id !== null)
			? words === null
			: entry_id !== null && kept !== null && place === null;
	return { what, actions, isGone };
}

/** Urgent reports whose account was deleted before we looked, so that they don't go unseen. */
export const withoutAccount = `SELECT id, date(until, 'unixepoch') AS goes FROM held_reports AS held
	WHERE ${isByItself} AND until > unixepoch() AND NOT EXISTS (SELECT 1 FROM reports WHERE id = held.id)
	ORDER BY held_at, id`;

export const holds = `SELECT id, date(held_at, 'unixepoch') AS held, date(until, 'unixepoch') AS goes, reference,
			${isByItself} AS is_short, until <= unixepoch() AS is_over, date(sent_at, 'unixepoch') AS sent, date(sent_at, 'unixepoch', '+5 years') AS ends, person_id,
			(SELECT body ->> '$.name' FROM held_things WHERE report_id = held.id
				AND what = 'account') AS name,
			(SELECT count(*) FROM held_files WHERE report_id = held.id AND state = 'waiting') AS waiting
			FROM held_reports AS held ORDER BY held_at, id`;

/** All that is held of report ?1, without its photos. */
export const heldOf = `SELECT what, body FROM (SELECT rowid AS nth, what, body FROM held_things WHERE report_id = ?1
			UNION ALL SELECT 1 << 60, 'photo', json_object('name', name, 'state', state) FROM held_files
				WHERE report_id = ?1) ORDER BY nth, body`;

/** Photos that a computer hid, whose author asked us to look again. */
export const askedAgain = `SELECT photo_checks.id, person_id, people.name, said, ${urgentAbout},
				datetime(asked_at, 'unixepoch') AS asked, asked_at, photo_checks.version,
				${mayNotBeSeen("photo_checks.person_id")} AS is_unseen,
				iif(visit_id = '', photo_checks.photo,
					'people/' || person_id || '/visits/' || visit_id || '/' || photo_checks.photo) AS file
			FROM photo_checks JOIN people ON people.id = person_id
			WHERE asked_at IS NOT NULL AND state = 'flagged' ORDER BY asked_at, photo_checks.id`;
