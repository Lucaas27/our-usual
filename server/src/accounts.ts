import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { disconnectApple } from "./apple.ts";
import { isBanned, keepOut } from "./banned.ts";
import { deleteAll, saveHeld } from "./held.ts";
import { newSignInCode, readToken } from "./identity.ts";
import type { Identity, Provider } from "./identity.ts";
import { hashOf, newKey } from "./keys.ts";
import { fileWaiting, readRows } from "./list-entries.ts";
import { notTooManyCodes, notTooManyFaces, notTooOften } from "./not-too-often.ts";
import { checkPhotos, hiddenFace } from "./photo-checks.ts";
import { rulesVersion } from "./rules-page.ts";
import { whyPhotosWait } from "./safety.ts";
import { aDay, canProve, isJpeg, modelOf, noStore, sessionLasts, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const longestName = 50;
const largestPhoto = 1024 * 1024;

export const accounts = new Hono<SignedIn>();
accounts.use(noStore);

const smallBody = bodyLimit({
	maxSize: 16 * 1024,
	onError: (c) => c.json({ error: "too_large" }, 413),
});

accounts.post("/sign-in/code", notTooManyCodes, async (c) =>
	c.json({ code: await newSignInCode(c.env.DB) }),
);

/** Opens the account this Apple or Google account belongs to, or makes a new one. */
accounts.post("/sign-in", notTooOften, smallBody, async (c) => {
	const identity = await identityFrom(c);
	if (!identity) {
		return c.json({ error: "not_verified" }, 401);
	}
	const known = await personOf(c.env.DB, identity);
	// Asked second, because the account goes in the same step that writes this down.
	if (!known && (await isBanned(c.env, identity))) {
		return c.json({ error: "banned" }, 403);
	}
	const personId = known ?? (await newPerson(c.env.DB, identity));
	const key = newKey();
	await c.env.DB.batch([
		c.env.DB.prepare(
			"INSERT INTO sessions (key_hash, person_id, must_prove, model) VALUES (?, ?, ?, ?)",
		).bind(await hashOf(key), personId, Number(canProve(c)), modelOf(c)),
		// Where Apple finds those phones goes with them.
		c.env.DB.prepare("DELETE FROM sessions WHERE last_used_at <= unixepoch() - ?").bind(
			sessionLasts,
		),
		forgetDeleted(c.env.DB),
	]);
	return c.json({ key, profile: await profileOf(c.env.DB, personId) });
});

accounts.post("/sign-out", signedIn, async (c) => {
	await c.env.DB.prepare("DELETE FROM sessions WHERE key_hash = ?").bind(c.get("keyHash")).run();
	return c.body(null, 204);
});

/** For someone who lost a device. The diary already on the others stays there. */
accounts.post("/sign-out/others", signedIn, async (c) => {
	await c.env.DB.prepare("DELETE FROM sessions WHERE person_id = ? AND key_hash <> ?")
		.bind(c.get("personId"), c.get("keyHash"))
		.run();
	return c.body(null, 204);
});

/** Every device that is signed in, this one first. A hash can't be used to sign in, so it can be the ID. */
accounts.get("/me/devices", signedIn, async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT key_hash AS id, model, last_used_at AS lastUsedAt, key_hash = ?2 AS isThis FROM sessions
		WHERE person_id = ?1 AND last_used_at > unixepoch() - ?3
		ORDER BY isThis DESC, last_used_at DESC, key_hash`,
	)
		.bind(c.get("personId"), c.get("keyHash"), sessionLasts)
		.all<{ id: string; model: string | null; lastUsedAt: number; isThis: number }>();
	return c.json({ devices: results.map((one) => ({ ...one, isThis: one.isThis === 1 })) });
});

/** Signs out one other device. It keeps the diary that is on it. This one leaves with /sign-out. */
accounts.delete("/me/devices/:id", signedIn, async (c) => {
	await c.env.DB.prepare(
		"DELETE FROM sessions WHERE key_hash = ?1 AND person_id = ?2 AND key_hash <> ?3",
	)
		.bind(c.req.param("id"), c.get("personId"), c.get("keyHash"))
		.run();
	return c.body(null, 204);
});

accounts.get("/me", signedIn, async (c) => c.json(await profileOf(c.env.DB, c.get("personId"))));

accounts.patch("/me", signedIn, smallBody, async (c) => {
	const name = nameFrom(await bodyOf(c));
	if (!name) {
		return c.json({ error: "invalid_name" }, 400);
	}
	await c.env.DB.prepare("UPDATE people SET name = ? WHERE id = ?")
		.bind(name, c.get("personId"))
		.run();
	return c.json(await profileOf(c.env.DB, c.get("personId")));
});

/** Someone accepts the rules, and says that they are 13 or over. They name the ones they saw. */
accounts.post("/me/rules", signedIn, smallBody, async (c) => {
	const { version } = await bodyOf(c);
	if (version !== rulesVersion) {
		return c.json({ error: "rules_changed" }, 409);
	}
	await c.env.DB.batch([
		c.env.DB.prepare(
			`UPDATE people SET rules_version = ?2, rules_accepted_at = unixepoch()
			WHERE id = ?1 AND rules_version IS NOT ?2`,
		).bind(c.get("personId"), version),
		fileWaiting(c.env.DB, c.get("personId")),
	]);
	c.executionCtx.waitUntil(checkPhotos(c.env));
	return c.json(await profileOf(c.env.DB, c.get("personId")));
});

/**
 * Whether the account in `people` was made but never used. A list counts as use too, because
 * deleting its owner would take it from everyone in it.
 */
const isNew = `(people.name IS NULL
	AND NOT EXISTS (SELECT 1 FROM diary WHERE diary.person_id = people.id)
	AND NOT EXISTS (SELECT 1 FROM list_people WHERE list_people.person_id = people.id))`;

/**
 * Someone new says no to the rules, perhaps because they are under 13, so nothing about them stays.
 * Only a ban outlives it, as it does when someone deletes their account. An account in use is never deleted here. `/me/delete` is for those.
 */
accounts.post("/me/refuse-rules", signedIn, smallBody, async (c) => {
	const personId = c.get("personId");
	const { appleCode } = await bodyOf(c);
	const subject = await appleSubjectOf(c.env.DB, personId);
	// It writes nothing to `deleted_sessions`: whatever is on their phones was never in this account.
	const steps = await c.env.DB.batch([
		...(await keepOut(c.env, personId, isNew)),
		c.env.DB.prepare(`DELETE FROM people WHERE id = ? AND ${isNew} RETURNING 1`).bind(personId),
	]);
	if (!steps.at(-1)?.results.length) {
		return c.json({ error: "account_in_use" }, 409);
	}
	if (subject && typeof appleCode === "string") {
		await disconnectApple(c.env, subject, appleCode).catch((error: unknown) =>
			console.error(String(error)),
		);
	}
	// They may have added a photo of themselves.
	await deleteFiles(c.env, personId).catch((error: unknown) => console.error(error));
	return c.body(null, 204);
});

const appleSubjectOf = (db: D1Database, personId: string) =>
	db
		.prepare("SELECT subject FROM sign_ins WHERE person_id = ? AND provider = 'apple'")
		.bind(personId)
		.first<string>("subject");

/** Deletes the account and everything in it, for good. */
accounts.post("/me/delete", signedIn, smallBody, async (c) => {
	const personId = c.get("personId");
	if (c.get("mustProve")) {
		const identity = await identityFrom(c);
		if (!identity) {
			return c.json({ error: "not_verified" }, 401);
		}
		if ((await personOf(c.env.DB, identity)) !== personId) {
			return c.json({ error: "not_yours" }, 403);
		}
	}
	const { appleCode } = await bodyOf(c);
	const subject = await appleSubjectOf(c.env.DB, personId);
	if (subject && typeof appleCode === "string") {
		// Apple says that the account must be deleted even when this doesn't work.
		await disconnectApple(c.env, subject, appleCode).catch((error: unknown) =>
			// As text, because the logs keep only where an error happened, not what it said.
			console.error(String(error)),
		);
	}
	// The files go first: once the person is gone, nobody could ask again after a problem.
	await deleteFiles(c.env, personId);
	await c.env.DB.batch([
		...(await keepOut(c.env, personId)),
		// So that each phone still signed in hears why it no longer is. For a day less than it could have
		// stayed signed in, so that all of these are gone within the year that the privacy policy says.
		c.env.DB.prepare(
			`INSERT INTO deleted_sessions (key_hash, expires_at)
			SELECT key_hash, unixepoch() + ? FROM sessions WHERE person_id = ?`,
		).bind(sessionLasts - aDay, personId),
		// The rest of what we keep about them goes with this row.
		c.env.DB.prepare("DELETE FROM people WHERE id = ?").bind(personId),
	]);
	// Another phone may have sent a photo in between.
	await deleteFiles(c.env, personId).catch((error: unknown) => console.error(error));
	return c.body(null, 204);
});

/** Lets go of phones that have had their year to hear that the account was deleted. */
export const forgetDeleted = (db: D1Database) =>
	db.prepare("DELETE FROM deleted_sessions WHERE expires_at <= unixepoch()");

/** What the law asks us to hold is copied first. If that fails, nothing is deleted. */
async function deleteFiles(env: Cloudflare.Env, personId: string) {
	await saveHeld(env, personId);
	await deleteAll(env.PHOTOS, `people/${personId}/`);
}

/** Adds the other way to sign in. It never moves one away from another account. */
accounts.post("/me/sign-ins", signedIn, notTooOften, smallBody, async (c) => {
	// Only versions from before the app stopped offering this ever ask.
	if (c.get("mustProve")) {
		return c.json({ error: "not_offered" }, 403);
	}
	const identity = await identityFrom(c);
	if (!identity) {
		return c.json({ error: "not_verified" }, 401);
	}
	if (await isBanned(c.env, identity)) {
		return c.json({ error: "banned" }, 403);
	}
	const personId = c.get("personId");
	await c.env.DB.prepare(
		"INSERT INTO sign_ins (provider, subject, person_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
	)
		.bind(identity.provider, identity.subject, personId)
		.run();
	const owner = await personOf(c.env.DB, identity);
	if (owner === undefined) {
		return c.json({ error: "already_has_one" }, 409);
	}
	if (owner !== personId) {
		return c.json({ error: "has_another_account" }, 409);
	}
	return c.json(await profileOf(c.env.DB, personId));
});

accounts.get("/me/photo", signedIn, async (c) => {
	const photo = await photoOf(c.env.DB, c.get("personId"));
	const file = photo && (await c.env.PHOTOS.get(photo));
	if (!file) {
		return c.json({ error: "no_photo" }, 404);
	}
	return c.body(file.body, 200, {
		"Content-Type": "image/jpeg",
		"X-Content-Type-Options": "nosniff",
	});
});

accounts.put(
	"/me/photo",
	signedIn,
	notTooManyFaces,
	bodyLimit({ maxSize: largestPhoto, onError: (c) => c.json({ error: "too_large" }, 413) }),
	async (c) => {
		const photo = new Uint8Array(await c.req.arrayBuffer());
		if (!isJpeg(photo)) {
			return c.json({ error: "not_a_photo" }, 400);
		}
		const personId = c.get("personId");
		const name = `people/${personId}/${crypto.randomUUID()}.jpg`;
		await c.env.PHOTOS.put(name, photo);
		if (!(await changePhoto(c, personId, name))) {
			// The account was deleted from another phone while the photo was on its way.
			await c.env.PHOTOS.delete(name);
			return c.json({ error: "signed_out" }, 401);
		}
		c.executionCtx.waitUntil(checkPhotos(c.env));
		return c.json(await profileOf(c.env.DB, personId));
	},
);

accounts.delete("/me/photo", signedIn, async (c) => {
	await changePhoto(c, c.get("personId"), null);
	return c.json(await profileOf(c.env.DB, c.get("personId")));
});

async function changePhoto(c: Context<SignedIn>, personId: string, name: string | null) {
	await saveHeld(c.env, personId);
	// In one step, so that of two photos at the same moment each sees the one before it. Otherwise one
	// file would stay with nothing naming it.
	const [before, changed] = await c.env.DB.batch<{ photo: string | null }>([
		c.env.DB.prepare("SELECT photo FROM people WHERE id = ?").bind(personId),
		c.env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(name, personId),
	]);
	const old = before?.results[0]?.photo;
	if (old) {
		await c.env.PHOTOS.delete(old);
	}
	return (changed?.meta.changes ?? 0) > 0;
}

async function photoOf(db: D1Database, personId: string) {
	return db.prepare("SELECT photo FROM people WHERE id = ?").bind(personId).first<string>("photo");
}

async function profileOf(db: D1Database, personId: string) {
	const [people, signIns] = await db.batch<Record<string, string | number | null>>([
		db
			.prepare(
				`SELECT name, photo, ${whyPhotosWait("people.id")} AS wait, ${hiddenFace} AS hidden,
					(SELECT iif(for_good, 'banned', 'suspended') FROM suspensions
						WHERE person_id = people.id) AS suspended,
					rules_version IS ?2 AS accepted, ${isNew} AS isNew
				FROM people WHERE id = ?1`,
			)
			.bind(personId, rulesVersion),
		db
			.prepare("SELECT provider FROM sign_ins WHERE person_id = ? ORDER BY provider")
			.bind(personId),
	]);
	const person = people?.results[0];
	return {
		id: personId,
		name: person?.name ?? null,
		// Changes with the photo, so a phone knows when to fetch it again.
		photo: typeof person?.photo === "string" ? await hashOf(person.photo) : null,
		// Why it doesn't show in public lists yet.
		photoWaits: person?.photo && typeof person.wait === "string" ? readRows(person.wait) : null,
		// Set while nobody else sees it, because of a check. See `photo-checks.ts`.
		photoHidden: typeof person?.hidden === "string" ? readRows(person.hidden) : null,
		// Whether we stopped them from sharing, and if it is for good.
		suspended: person?.suspended ?? null,
		signIns: signIns?.results.map(({ provider }) => provider) ?? [],
		// The rules they still have to accept. A new account can't be used until they do.
		rules: person?.accepted ? null : { version: rulesVersion, isNew: person?.isNew === 1 },
	};
}

async function personOf(db: D1Database, { provider, subject }: Identity) {
	const id = await db
		.prepare("SELECT person_id FROM sign_ins WHERE provider = ? AND subject = ?")
		.bind(provider, subject)
		.first<string>("person_id");
	return id ?? undefined;
}

async function newPerson(db: D1Database, identity: Identity) {
	const id = crypto.randomUUID();
	try {
		await db.batch([
			db.prepare("INSERT INTO people (id) VALUES (?)").bind(id),
			db
				.prepare("INSERT INTO sign_ins (provider, subject, person_id) VALUES (?, ?, ?)")
				.bind(identity.provider, identity.subject, id),
		]);
		return id;
	} catch (error) {
		// Two first sign-ins at the same moment: the other one won, and this one made nothing.
		const other = await personOf(db, identity);
		if (other) {
			return other;
		}
		throw error;
	}
}

async function identityFrom(c: Context<SignedIn>) {
	const { provider, token } = await bodyOf(c);
	return isProvider(provider) && typeof token === "string"
		? readToken(c.env, provider, token)
		: undefined;
}

/** What a phone may send. Anything could be in it until it is checked. */
type Body = {
	provider?: unknown;
	token?: unknown;
	name?: unknown;
	appleCode?: unknown;
	version?: unknown;
};

async function bodyOf(c: Context<SignedIn>): Promise<Body> {
	const body: unknown = await c.req.json().catch(() => undefined);
	return typeof body === "object" && body !== null ? { ...body } : {};
}

function isProvider(value: unknown): value is Provider {
	return value === "apple" || value === "google";
}

function nameFrom({ name }: Body) {
	const tidy = typeof name === "string" ? name.replaceAll(/\s+/g, " ").trim() : "";
	return tidy.length <= longestName ? tidy : undefined;
}
