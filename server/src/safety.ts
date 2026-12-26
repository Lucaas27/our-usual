import { Hono } from "hono";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Blocking, suspending, and what a report hides. Everything that shows one person something of another's must use
// the rules here, in lists for chosen people and in public ones alike. Reporting is in `reports.ts`.

/** Whether we suspended the person in `who`, or either of the two. */
export const isSuspended = (...who: Array<string>) =>
	`EXISTS (SELECT 1 FROM suspensions WHERE suspensions.person_id IN (${who.join(", ")}))`;

/**
 * Whether one of these two has blocked the other, or we suspended one of them. Someone suspended is
 * apart from everybody, both ways, so that nobody is read by a person they can no longer see.
 */
export const areApart = (one: string, other: string) => `(${one} <> ${other} AND (
	EXISTS (SELECT 1 FROM blocks
		WHERE (blocks.person_id = ${one} AND blocks.blocked_id = ${other})
			OR (blocks.person_id = ${other} AND blocks.blocked_id = ${one}))
	OR ${isSuspended(one, other)}))`;

/** Whether the visit in `entry` is one that person ?1 would rather not see, or may not. */
export const isKeptAway = `(${areApart("?1", "entry.person_id")} OR EXISTS (SELECT 1 FROM reports
	WHERE reports.reporter_id = ?1 AND reports.person_id = entry.person_id
		AND reports.entry_id = entry.entry_id AND reports.comment_id IS NULL))`;

/** Whether person ?1 reported the comment in `talk`. */
export const isReported = `EXISTS (SELECT 1 FROM reports
	WHERE reports.reporter_id = ?1 AND reports.comment_id = talk.id)`;

/** How long a new account's photos stay out of public lists. */
const newFor = 3 * 24 * 60 * 60;
/** This many people have to report something before it hides from others too. */
const enoughReports = 2;

/**
 * Why the photos of `who`'s visit `entry`, or else the photo of `who`, wait before everyone may see
 * them in public lists: two people reported it and we haven't looked, or the account is new. Null
 * when they don't. The people in a list see them all the same.
 */
export const whyPhotosWait = (who: string, entry = "NULL") => `(CASE
	WHEN (SELECT count(DISTINCT coalesce(reporter_id, id)) FROM reports WHERE handled_at IS NULL
		AND reports.person_id = ${who} AND reports.entry_id IS ${entry} AND comment_id IS NULL
		AND (reports.entry_id IS NOT NULL OR reports.list_id IS NULL))
		>= ${enoughReports} THEN json_object('why', 'reported')
	ELSE (SELECT json_object('why', 'new', 'until', newcomer.created_at + ${newFor})
		FROM people AS newcomer
		WHERE newcomer.id = ${who} AND newcomer.created_at > unixepoch() - ${newFor}) END)`;

/** Whether they wait for person ?1. Everyone sees their own. */
export const isWaiting = (who: string, entry?: string) =>
	`(${who} <> ?1 AND ${whyPhotosWait(who, entry)} IS NOT NULL)`;

export const safety = new Hono<SignedIn>();
safety.use(noStore);
safety.use("/blocks/*", signedIn);

/** The people this person blocked, the latest first. */
safety.get("/blocks", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT people.id, people.name FROM blocks JOIN people ON people.id = blocked_id
		WHERE person_id = ? ORDER BY blocks.created_at DESC, people.id`,
	)
		.bind(c.get("personId"))
		.all<{ id: string; name: string | null }>();
	return c.json({ people: results });
});

/** Rows of person ?2 in a list of person ?1, and the other way round. */
const inEachOthers = (who: string) => `(${who} = ?2 AND list_id IN (
		SELECT id FROM lists WHERE owner_id = ?1))
	OR (${who} = ?1 AND list_id IN (SELECT id FROM lists WHERE owner_id = ?2))`;

/** They also leave each other's lists, with everything they put or said there. */
safety.put("/blocks/:person", async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const isThere =
		me !== other &&
		(await c.env.DB.prepare("SELECT 1 FROM people WHERE id = ?").bind(other).first());
	if (!isThere) {
		return c.json({ error: "no_person" }, 404);
	}
	await c.env.DB.batch(
		[
			"INSERT INTO blocks (person_id, blocked_id) VALUES (?1, ?2) ON CONFLICT DO NOTHING",
			`DELETE FROM list_people WHERE ${inEachOthers("person_id")}`,
			`DELETE FROM list_entries WHERE taken_out = 0 AND (${inEachOthers("person_id")})`,
			`DELETE FROM list_comments WHERE ${inEachOthers("author_id")}`,
			`DELETE FROM list_reactions WHERE ${inEachOthers("author_id")}`,
		].map((step) => c.env.DB.prepare(step).bind(me, other)),
	);
	return c.body(null, 204);
});

/** Nobody goes back into a list by this. They have to be invited again. */
safety.delete("/blocks/:person", async (c) => {
	await c.env.DB.prepare("DELETE FROM blocks WHERE person_id = ? AND blocked_id = ?")
		.bind(c.get("personId"), c.req.param("person"))
		.run();
	return c.body(null, 204);
});
