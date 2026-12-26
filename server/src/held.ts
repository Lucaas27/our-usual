// What we keep of a report whatever happens to the account: see `hold.ts`. Nothing here has an address,
// so the app can never ask for it. The database keeps the words, and this looks after the photos.

import { holdByItself } from "./hold.ts";

/** Apart from `people/`, where everything of someone who deletes their account goes. */
const heldUnder = (reportId: string) => `held/${reportId}/`;

/** The free plan allows each request only so many calls, and each photo takes two. */
const mostSaved = 300;
/** So that not too many photos are open at once. */
const together = 5;
/** How many are marked at a time, because the free plan allows few calls to the database. */
const mostMarked = 25;

/**
 * Holds an urgent report by itself, and says whether it did. Copying its photos may fail here: they are
 * then copied at the next check, or before anything of theirs is deleted.
 */
export async function holdUrgent(env: Cloudflare.Env, reportId: string) {
	const [first] = await env.DB.batch(
		holdByItself.map((step) => env.DB.prepare(step).bind(reportId)),
	);
	return Boolean(first?.meta.changes);
}

type Waiting = { reportId: string; name: string; source: string; otherSource: string | null };

/**
 * Copies the photos of held reports that aren't copied yet: everyone's, or only those of one person.
 * Call it for them before deleting or replacing any file of theirs. It fails when some are left, so
 * that nothing is deleted before it is safe, and trying again carries on from there.
 */
export async function saveHeld(env: Cloudflare.Env, personId?: string) {
	const isMore = await save(env, "(?1 IS NULL OR person_id = ?1)", personId ?? null);
	if (personId && isMore) {
		throw new Error("There is more to hold before anything can be deleted");
	}
}

/** The same for one report. */
export const saveHeldOf = (env: Cloudflare.Env, reportId: string) =>
	save(env, "report_id = ?1", reportId);

/** Says whether there is more. */
async function save(env: Cloudflare.Env, whose: string, id: string | null) {
	const { results } = await env.DB.prepare(
		`SELECT report_id AS reportId, name, source, other_source AS otherSource
		FROM held_files JOIN held_reports ON held_reports.id = report_id
		WHERE state = 'waiting' AND until > unixepoch() AND ${whose}
		ORDER BY held_at, name LIKE 'reported-%' DESC, name LIMIT ${mostSaved + 1}`,
	)
		.bind(id)
		.all<Waiting>();
	const now = results.slice(0, mostSaved);
	for (let start = 0; start < now.length; start += mostMarked) {
		const some = now.slice(start, start + mostMarked);
		const done: Array<{ reportId: string; name: string; state: string }> = [];
		for (let first = 0; first < some.length; first += together) {
			const states = some
				.slice(first, first + together)
				.map(async ({ reportId, name, ...from }) => ({
					reportId,
					name,
					state: await copy(env.PHOTOS, { reportId, name, ...from }),
				}));
			done.push(...(await Promise.all(states)));
		}
		await env.DB.prepare(
			`UPDATE held_files SET state = done.value ->> '$.state' FROM json_each(?) AS done
			WHERE report_id = done.value ->> '$.reportId' AND name = done.value ->> '$.name'
				AND state = 'waiting'`,
		)
			.bind(JSON.stringify(done))
			.run();
	}
	return results.length > mostSaved;
}

async function copy(bucket: R2Bucket, { reportId, name, source, otherSource }: Waiting) {
	const file =
		(await bucket.get(source)) ?? (otherSource === null ? null : await bucket.get(otherSource));
	if (!file) {
		return "missing";
	}
	await bucket.put(`${heldUnder(reportId)}${name}`, file.body);
	return "saved";
}

/** How many files go at a time. The bucket deletes up to 1,000 in one call. */
const mostRemoved = 100;

/**
 * Deletes the files of profile photos that we took off. One that belongs to someone of whom something
 * still has to be copied stays until that is done, so call `saveHeld` first.
 */
export async function deleteRemoved(env: Cloudflare.Env) {
	const { results } = await env.DB.prepare(
		`SELECT key FROM removed_photos WHERE NOT EXISTS (SELECT 1 FROM held_files
			JOIN held_reports ON held_reports.id = report_id
			WHERE held_reports.person_id = removed_photos.person_id AND state = 'waiting'
				AND until > unixepoch()) LIMIT ${mostRemoved}`,
	).all<{ key: string }>();
	if (results.length === 0) {
		return;
	}
	const keys = results.map(({ key }) => key);
	await env.PHOTOS.delete(keys);
	await env.DB.prepare("DELETE FROM removed_photos WHERE key IN (SELECT value FROM json_each(?))")
		.bind(JSON.stringify(keys))
		.run();
}

/** How many held reports are cleared at a time. Each takes two calls, or three. */
const mostCleared = 100;

/**
 * Lets go of what was held once its time is over. Of a report that we sent, the reference stays for
 * five years, without whose it was.
 */
export async function clearHeld(env: Cloudflare.Env) {
	const { results } = await env.DB.prepare(
		`SELECT id FROM held_reports WHERE until <= unixepoch() AND person_id IS NOT NULL
		ORDER BY until LIMIT ${mostCleared}`,
	).all<{ id: string }>();
	for (const { id } of results) {
		// What is in the bucket, and not what the database says, so that nothing can stay behind.
		await deleteAll(env.PHOTOS, heldUnder(id));
	}
	// All of them in as few calls as one, because the free plan allows only so many to the database.
	const ids = JSON.stringify(results.map(({ id }) => id));
	const these = "IN (SELECT value FROM json_each(?))";
	await env.DB.batch([
		...[
			`DELETE FROM held_files WHERE report_id ${these}`,
			`DELETE FROM held_things WHERE report_id ${these}`,
			`DELETE FROM held_reports WHERE id ${these} AND sent_at IS NULL`,
			`UPDATE held_reports SET person_id = NULL WHERE id ${these}`,
		].map((step) => env.DB.prepare(step).bind(ids)),
		env.DB.prepare(
			"DELETE FROM held_reports WHERE person_id IS NULL AND sent_at <= unixepoch('now', '-5 years')",
		),
	]);
}

/** Deletes every file whose name starts like this. */
export async function deleteAll(bucket: R2Bucket, prefix: string) {
	for (;;) {
		const { objects } = await bucket.list({ prefix });
		if (objects.length === 0) {
			return;
		}
		await bucket.delete(objects.map(({ key }) => key));
	}
}
