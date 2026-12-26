import { Hono } from "hono";
import { mailProblem, mailUs } from "./mail.ts";
import { whyNoVerdict } from "./no-verdict.ts";
import { service } from "./photo-judge.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Photos that other people could see are checked by a computer first. Triggers in the database write
// down which need it, in `photo_checks` (migration 0024). Everything that gives one person a photo of
// another's, or its name, must use the rule here. See docs/adr/2026-12-26-a-computer-checks-shared-photos.md.

/**
 * Whether photos are checked at all. We switch it on by hand (`check-photos` in docs/safety.md). Until
 * then others see every photo that is shared with them, and none is sent anywhere. Switched off
 * again, only those that were flagged stay hidden.
 */
const isOn = "EXISTS (SELECT 1 FROM photo_checking)";

/**
 * Whether others may see a photo: one of `who`'s visit `entry`, or of `who` if that is `''`. Which
 * others is for the rules in `lists.ts`, `public-lists.ts` and `safety.ts`. All of them must agree.
 */
const isCleared = (who: string, entry: string, photo: string) => `(SELECT CASE
	WHEN ${isOn} THEN coalesce(max(seen.state IN ('clear', 'old')), 0)
	ELSE coalesce(max(seen.state <> 'flagged'), 1) END
	FROM photo_checks AS seen WHERE seen.person_id = ${who} AND seen.visit_id = ${entry}
		AND seen.photo = ${photo})`;

/** The photo of the person in `people`, if `viewer` may see it. Everyone sees their own. */
export const faceFor = (viewer: string) => `iif(people.id = ${viewer}
	OR ${isCleared("people.id", "''", "people.photo")}, people.photo, NULL)`;

const shotsFor = (viewer: string) => `FROM json_each(diary.body, '$.photos') AS shot
	WHERE diary.person_id = ${viewer} OR ${isCleared("diary.person_id", "diary.id", "shot.value")}`;
/** The names of the photos of the visit in `diary` that `viewer` may see, as JSON. */
export const photosFor = (viewer: string) =>
	`(SELECT json_group_array(shot.value ORDER BY shot.key) ${shotsFor(viewer)})`;
/** The first of them, or null. */
export const coverFor = (viewer: string) =>
	`(SELECT shot.value ${shotsFor(viewer)} ORDER BY shot.key LIMIT 1)`;

/** How long a photo waits before its author hears of it. Most take a second or two. */
const waitsQuietly = 60;
/** What the author of the photo in `hidden` is told: that others don't see it, and `why`. */
const toItsAuthor = `json_object('id', hidden.id, 'photo', hidden.photo, 'why', hidden.state,
	'asked', json(iif(hidden.asked_at IS NULL, 'false', 'true')))`;
const isWorthTelling = `(hidden.state = 'flagged' OR (${isOn} AND (hidden.state = 'failed'
	OR (hidden.state = 'waiting' AND hidden.due_at IS NOT NULL
		AND hidden.since <= unixepoch() - ${waitsQuietly}))))`;
/** The photos of the visit in `diary` that others don't see, for its author only. */
export const hiddenIn = (viewer: string) => `iif(diary.person_id = ${viewer},
	(SELECT json_group_array(${toItsAuthor}) FROM photo_checks AS hidden
		WHERE hidden.person_id = diary.person_id AND hidden.visit_id = diary.id
			AND ${isWorthTelling}), '[]')`;
/** The same for the photo of the person in `people`. Null if others see it. */
export const hiddenFace = `(SELECT ${toItsAuthor} FROM photo_checks AS hidden
	WHERE hidden.person_id = people.id AND hidden.visit_id = '' AND hidden.photo = people.photo
		AND ${isWorthTelling})`;

type Photo = { personId: string; visitId: string; photo: string };
/** Where it is in the bucket. Someone's own photo has its whole name in the database. */
const keyOf = ({ personId, visitId, photo }: Photo) =>
	visitId === "" ? photo : `people/${personId}/visits/${visitId}/${photo}`;

/**
 * The file of a photo, for `viewer`. It must be the very upload that was checked: a new one can
 * arrive under the same name a moment before the database hears of it.
 */
export async function openPhoto(env: Cloudflare.Env, viewer: string, which: Photo) {
	if (viewer === which.personId) {
		return env.PHOTOS.get(keyOf(which));
	}
	const check = await env.DB.prepare(
		`SELECT version, ${isOn} AND state IS NOT 'old' AS isExact FROM (SELECT 1)
			LEFT JOIN photo_checks ON person_id = ?1 AND visit_id = ?2 AND photo = ?3
			WHERE ${isCleared("?1", "?2", "?3")}`,
	)
		.bind(which.personId, which.visitId, which.photo)
		.first<{ version: string | null; isExact: number }>();
	const file = check && (await env.PHOTOS.get(keyOf(which)));
	return file && (!check.isExact || file.version === check.version) ? file : null;
}

const hashOfFile = async (file: BufferSource) =>
	new Uint8Array(await crypto.subtle.digest("SHA-256", file)).toHex();

/**
 * A photo arrived, perhaps over one that was checked. A phone sends all of its photos again after
 * signing in, so the same file keeps its answer. `before` is the file that was there. Its etag is only
 * good enough for a photo from before the checks, because two pictures can be made to share one.
 */
export async function noteUpload(
	db: D1Database,
	{ personId, visitId, photo }: Photo,
	file: BufferSource,
	{ before, now }: { before: R2Object | null; now: R2Object | null },
) {
	const isSame = before !== null && before.etag === now?.etag ? 1 : 0;
	await db
		.prepare(
			`UPDATE photo_checks SET version = ?4, hash = ?5, (state, said, since, tries, due_at, checked_at, asked_at) = (
				SELECT state, said, since, tries, due_at, checked_at, asked_at
					WHERE hash = ?5 OR (state = 'old' AND hash IS NULL AND ?6)
				UNION ALL SELECT iif(${isOn}, 'waiting', 'old'), NULL, unixepoch(), 0, unixepoch(), NULL, NULL
				LIMIT 1)
			WHERE person_id = ?1 AND visit_id = ?2 AND photo = ?3`,
		)
		.bind(personId, visitId, photo, now?.version ?? null, await hashOfFile(file), isSame)
		.run();
}

/**
 * How much one run may do. The free plan gives each 10 ms to compute, and turning a photo of 600 KB
 * into text takes about 1. The app's photos are a few hundred KB, and the largest we take is 3 MB.
 */
const mostInARun = 3;
const enoughBytes = 600 * 1024;

const aMinute = 60;
const anHour = 60 * aMinute;
const aDay = 24 * anHour;
/** After this many, with others going well meanwhile, the problem is the photo and not the service. */
const mostTries = 5;

type Claimed = Photo & {
	id: string;
	version: string | null;
	tries: number;
	state: string;
	isShared: number;
};

/**
 * Takes the photo that has waited longest, so that no other run takes it too. If this run dies, it is
 * due again in ten minutes. `states` go one after the other.
 */
const claim = (db: D1Database, states: Array<string>) =>
	db
		.prepare(
			`UPDATE photo_checks SET tries = tries + 1, due_at = unixepoch() + ${10 * aMinute}
			WHERE ${isOn} AND id = (SELECT id FROM (${states
				.map(
					(state, index) => `SELECT * FROM (SELECT id, ${index} AS turn FROM photo_checks
						WHERE state = '${state}' AND due_at <= unixepoch() ORDER BY due_at LIMIT 1)`,
				)
				.join(" UNION ALL ")}) ORDER BY turn LIMIT 1)
			RETURNING id, person_id AS personId, visit_id AS visitId, photo, version, tries, state,
				(visit_id = '' OR EXISTS (SELECT 1 FROM list_entries AS entry
					JOIN lists ON lists.id = entry.list_id
					WHERE entry.person_id = photo_checks.person_id AND entry.entry_id = photo_checks.visit_id
						AND entry.taken_out = 0 AND lists.audience <> 'me')) AS isShared`,
		)
		.first<Claimed>();

/** Checks a few of the photos that wait. Never throws, because it runs after the answer. */
export async function checkPhotos(env: Cloudflare.Env, states = ["waiting"], most = mostInARun) {
	try {
		let bytes = 0;
		for (let count = 0; count < most && bytes < enoughBytes; count += 1) {
			const photo = await claim(env.DB, states);
			const size = photo ? await check(env, photo) : undefined;
			if (size === undefined) {
				return;
			}
			bytes += size;
		}
	} catch (error) {
		console.error(error);
	}
}

/** Gives the size of what it checked, or nothing if the others had better wait too. */
async function check(env: Cloudflare.Env, photo: Claimed) {
	// Whoever made it private again may keep it private from the computer too. Sharing it again, or
	// sending the file, makes it due.
	const file = photo.isShared ? await env.PHOTOS.get(keyOf(photo)) : null;
	if (!file) {
		await settle(env.DB, photo, "due_at = NULL, tries = 0");
		return 0;
	}
	if (!service.isReady(env) || !(await mayAsk(env, photo.state === "waiting"))) {
		await file.body.cancel();
		await settle(env.DB, photo, `due_at = unixepoch() + ${anHour}, tries = 1`);
		return undefined;
	}
	try {
		const bytes = new Uint8Array(await file.arrayBuffer());
		const { isFlagged, said } = await service.judge(env, bytes);
		await settle(
			env.DB,
			photo,
			`state = '${isFlagged ? "flagged" : "clear"}', said = ?3, version = ?4, hash = ?5, tries = 0,
				due_at = NULL, checked_at = unixepoch()`,
			said,
			file.version,
			await hashOfFile(bytes),
		);
		return file.size;
	} catch (error) {
		const { code, isPhotosFault } = whyNoVerdict(error);
		// Not an error, because Cloudflare emails us about those, and `tellOfWaiting` does so once.
		console.warn(`A photo wasn’t checked: ${code}`);
		if (isPhotosFault) {
			await settle(env.DB, photo, "state = 'failed', due_at = NULL");
			return file.size;
		}
		// A spoiled photo and a service that is down look the same, unless others went well since.
		const others = `EXISTS (SELECT 1 FROM photo_checks AS other
			WHERE other.checked_at > unixepoch() - ${anHour})`;
		const isHopeless = `(tries >= ${mostTries} AND ${others})`;
		await settle(
			env.DB,
			photo,
			`state = iif(state = 'waiting' AND ${isHopeless}, 'failed', state),
				due_at = unixepoch() + iif(${isHopeless}, ${aDay}, ${photo.tries < 3 ? 10 * aMinute : anHour})`,
		);
		return undefined;
	}
}

/**
 * Counts one more look, unless this month has had as many as it may. Those that don't answer count
 * too, because they may cost as much. Photos from before the checks only get the first half.
 */
async function mayAsk(env: Cloudflare.Env, isNew: boolean) {
	const most = Math.floor((Number(env.PHOTO_CHECKS_A_MONTH) || 0) / (isNew ? 1 : 2));
	const { meta } = await env.DB.prepare(
		`INSERT INTO photo_check_counts (month, asked)
		SELECT strftime('%Y-%m', 'now'), 1 WHERE ?1 >= 1
		ON CONFLICT (month) DO UPDATE SET asked = asked + 1 WHERE asked < ?1`,
	)
		.bind(most)
		.run();
	return meta.changes > 0;
}

/** Writes down how it went, unless another file arrived under the same name meanwhile. */
const settle = (
	db: D1Database,
	{ id, version }: Claimed,
	set: string,
	...more: Array<string | number>
) =>
	db
		.prepare(`UPDATE photo_checks SET ${set} WHERE id = ?1 AND version IS ?2`)
		.bind(id, version, ...more)
		.run();

/** How long a photo waits before we hear of it. */
const waitsTooLong = anHour;
const betweenEmails = 20 * anHour;

/**
 * Emails us once when photos can't be checked, as when the month's limit is reached. Not again
 * until all have been, and never twice in a day.
 */
export async function tellOfWaiting(env: Cloudflare.Env) {
	const waiting = await env.DB.prepare(
		`SELECT count(*) AS waiting FROM photo_checks WHERE ${isOn} AND state = 'waiting' AND due_at IS NOT NULL
			AND tries > 0 AND since <= unixepoch() - ${waitsTooLong}`,
	).first<number>("waiting");
	if (!waiting) {
		await env.DB.prepare(
			`DELETE FROM photo_check_alarm WHERE told_at <= unixepoch() - ${betweenEmails}`,
		).run();
		return;
	}
	if (await env.DB.prepare("SELECT 1 FROM photo_check_alarm").first()) {
		return;
	}
	try {
		await mailUs(env, {
			subject: "Shared photos are waiting to be checked",
			text: "The computer that checks them hasn’t answered for an hour or more, its key is missing, or this month’s limit is reached. Until they are checked, only their authors see them. It goes on trying by itself, and this is the only email about it. docs/safety.md says what to look at.",
		});
	} catch (error) {
		// Not marked, so the next check tries again.
		console.error(mailProblem(error));
		return;
	}
	await env.DB.prepare(
		"INSERT INTO photo_check_alarm (only) VALUES (1) ON CONFLICT DO NOTHING",
	).run();
}

/** When the live server checks what waits, beside doing so after each upload. */
export const everyMinute = "* * * * *";

/**
 * Photos from before there were checks take turns, one every ten minutes, so that
 * new ones never wait for them. So do those that failed, once a day each.
 */
export async function checkOnTime(env: Cloudflare.Env, time: number) {
	await checkPhotos(env);
	if (new Date(time).getUTCMinutes() % 10 === 0) {
		await checkPhotos(env, ["old", "failed"], 1);
		await tellOfWaiting(env);
	}
}

export const photoChecks = new Hono<SignedIn>();
photoChecks.use("/photo-checks/*", noStore, signedIn);

/** Someone asked us to look again at a photo of theirs. What they wrote comes by `/contact`. */
photoChecks.put("/photo-checks/:id/asked", async (c) => {
	const { meta } = await c.env.DB.prepare(
		`UPDATE photo_checks SET asked_at = coalesce(asked_at, unixepoch())
		WHERE id = ? AND person_id = ? AND state = 'flagged'`,
	)
		.bind(c.req.param("id"), c.get("personId"))
		.run();
	return meta.changes ? c.body(null, 204) : c.json({ error: "no_photo" }, 404);
});
