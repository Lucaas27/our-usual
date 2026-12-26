import { Hono } from "hono";
import { inList } from "./list-entries.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// "Interested", which people in a list say about a place to try, to find somewhere they would all
// go. It isn't a reaction: nobody outside the list can say it or see it, even while the list is
// public, and nobody is notified. Whoever puts a place in the list says it by doing so: see
// migrations/0021_own_interest.sql.

/** The place to try ?4 of person ?3 in list ?2, if person ?1 is in that list and can see it. */
const placeToTry = `${inList} AND entry.person_id = ?3 AND entry.entry_id = ?4 AND diary.kind = 'want'`;

export const listInterests = new Hono<SignedIn>();
listInterests.use(noStore);
listInterests.use("/lists/*", signedIn);

const path = "/lists/:list/people/:person/entries/:entry/interested";

listInterests.put(path, async (c) => {
	const { list, person, entry } = c.req.param();
	const bound = [c.get("personId"), list, person, entry];
	const [found] = await c.env.DB.batch([
		c.env.DB.prepare(`SELECT 1 ${placeToTry}`).bind(...bound),
		c.env.DB.prepare(
			`INSERT INTO list_interests (list_id, person_id, entry_id, author_id)
			SELECT lists.id, entry.person_id, entry.entry_id, ?1 ${placeToTry} ON CONFLICT DO NOTHING`,
		).bind(...bound),
	]);
	return found?.results.length ? c.body(null, 204) : c.json({ error: "no_entry" }, 404);
});

listInterests.delete(path, async (c) => {
	const { list, person, entry } = c.req.param();
	await c.env.DB.prepare(
		`DELETE FROM list_interests WHERE author_id = ? AND list_id = ? AND person_id = ?
			AND entry_id = ?`,
	)
		.bind(c.get("personId"), list, person, entry)
		.run();
	return c.body(null, 204);
});
