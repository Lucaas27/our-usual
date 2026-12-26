// What the law asks us to keep after a report to the National Crime Agency. Only a command in
// `server/safety/` holds a report, and nothing here has an address, so the app can never ask for it.
// The database keeps the words, and this looks after the photos. See docs/safety.md.

/** Apart from `people/`, where everything of someone who deletes their account goes. */
const heldUnder = (reportId: string) => `held/${reportId}/`;

/** The free plan allows each request only so many calls, and each photo takes two. */
const mostSaved = 300;
/** So that not too many photos are open at once. */
const together = 5;

type Waiting = { reportId: string; name: string; source: string; otherSource: string | null };

/**
 * Copies the photos of held reports that aren't copied yet: everyone's, or only those of one person.
 * Call it for them before deleting or replacing any file of theirs. It fails when some are left, so
 * that nothing is deleted before it is safe, and trying again carries on from there.
 */
export async function saveHeld(env: Cloudflare.Env, personId?: string) {
	const { results } = await env.DB.prepare(
		`SELECT report_id AS reportId, name, source, other_source AS otherSource
		FROM held_files JOIN held_reports ON held_reports.id = report_id
		WHERE state = 'waiting' AND until > unixepoch() AND (?1 IS NULL OR person_id = ?1)
		ORDER BY held_at, name LIKE 'reported-%' DESC, name LIMIT ${mostSaved + 1}`,
	)
		.bind(personId ?? null)
		.all<Waiting>();
	const now = results.slice(0, mostSaved);
	for (let start = 0; start < now.length; start += together) {
		const some = now.slice(start, start + together);
		const states = await Promise.all(some.map((one) => save(env.PHOTOS, one)));
		await env.DB.batch(
			some.map(({ reportId, name }, index) =>
				env.DB.prepare("UPDATE held_files SET state = ?3 WHERE report_id = ?1 AND name = ?2").bind(
					reportId,
					name,
					states[index],
				),
			),
		);
	}
	if (personId && results.length > mostSaved) {
		throw new Error("There is more to hold before anything can be deleted");
	}
}

async function save(bucket: R2Bucket, { reportId, name, source, otherSource }: Waiting) {
	const file =
		(await bucket.get(source)) ?? (otherSource === null ? null : await bucket.get(otherSource));
	if (!file) {
		return "missing";
	}
	await bucket.put(`${heldUnder(reportId)}${name}`, file.body);
	return "saved";
}

/** How many held reports are cleared at a time. */
const mostCleared = 20;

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
		await env.DB.batch(
			[
				"DELETE FROM held_files WHERE report_id = ?",
				"DELETE FROM held_things WHERE report_id = ?",
				"DELETE FROM held_reports WHERE id = ? AND sent_at IS NULL",
				"UPDATE held_reports SET person_id = NULL WHERE id = ?",
			].map((step) => env.DB.prepare(step).bind(id)),
		);
	}
	await env.DB.prepare(
		"DELETE FROM held_reports WHERE person_id IS NULL AND sent_at <= unixepoch('now', '-5 years')",
	).run();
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
