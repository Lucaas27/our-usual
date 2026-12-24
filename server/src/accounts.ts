import { Hono } from "hono";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { newSignInCode, readToken } from "./identity.ts";
import type { Identity, Provider } from "./identity.ts";
import { hashOf, newKey } from "./keys.ts";

/** A phone that hasn't been used for this long has to sign in again. */
const sessionLasts = 365 * 24 * 60 * 60;
const aDay = 24 * 60 * 60;
const longestName = 50;
const largestPhoto = 1024 * 1024;

export type SignedIn = {
	Bindings: Cloudflare.Env;
	Variables: { personId: string; keyHash: string };
};

export const accounts = new Hono<SignedIn>();

// These are private, so no cache on the way may keep them.
accounts.use(async (c, next) => {
	await next();
	c.header("Cache-Control", "no-store");
});

const smallBody = bodyLimit({
	maxSize: 16 * 1024,
	onError: (c) => c.json({ error: "too_large" }, 413),
});

/** Anyone can call these, so one address may only try so often. */
const notTooOften: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.SIGN_IN_LIMIT.limit({
		key: c.req.header("CF-Connecting-IP") ?? "unknown",
	});
	if (!success) {
		return c.json({ error: "too_many_tries" }, 429);
	}
	return next();
};

/** Lets a request through only with the key of a signed-in phone, and says whose it is. */
export const signedIn: MiddlewareHandler<SignedIn> = async (c, next) => {
	const key = /^Bearer ([\w-]{43})$/.exec(c.req.header("Authorization") ?? "")?.[1];
	const keyHash = key && (await hashOf(key));
	const session =
		keyHash &&
		(await c.env.DB.prepare(
			`SELECT person_id AS personId, last_used_at <= unixepoch() - ?2 AS isStale
			FROM sessions WHERE key_hash = ?1 AND last_used_at > unixepoch() - ?3`,
		)
			.bind(keyHash, aDay, sessionLasts)
			.first<{ personId: string; isStale: number }>());
	if (!keyHash || !session) {
		return c.json({ error: "signed_out" }, 401);
	}
	if (session.isStale) {
		await c.env.DB.prepare("UPDATE sessions SET last_used_at = unixepoch() WHERE key_hash = ?")
			.bind(keyHash)
			.run();
	}
	c.set("personId", session.personId);
	c.set("keyHash", keyHash);
	return next();
};

accounts.post("/sign-in/code", notTooOften, async (c) =>
	c.json({ code: await newSignInCode(c.env.DB) }),
);

/** Opens the account this Apple or Google account belongs to, or makes a new one. */
accounts.post("/sign-in", notTooOften, smallBody, async (c) => {
	const identity = await identityFrom(c);
	if (!identity) {
		return c.json({ error: "not_verified" }, 401);
	}
	const personId = (await personOf(c.env.DB, identity)) ?? (await newPerson(c.env.DB, identity));
	const key = newKey();
	await c.env.DB.prepare("INSERT INTO sessions (key_hash, person_id) VALUES (?, ?)")
		.bind(await hashOf(key), personId)
		.run();
	return c.json({ key, profile: await profileOf(c.env.DB, personId) });
});

accounts.post("/sign-out", signedIn, async (c) => {
	await c.env.DB.prepare("DELETE FROM sessions WHERE key_hash = ?").bind(c.get("keyHash")).run();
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

/** Adds the other way to sign in. It never moves one away from another account. */
accounts.post("/me/sign-ins", signedIn, notTooOften, smallBody, async (c) => {
	const identity = await identityFrom(c);
	if (!identity) {
		return c.json({ error: "not_verified" }, 401);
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
	bodyLimit({ maxSize: largestPhoto, onError: (c) => c.json({ error: "too_large" }, 413) }),
	async (c) => {
		const photo = new Uint8Array(await c.req.arrayBuffer());
		if (!isJpeg(photo)) {
			return c.json({ error: "not_a_photo" }, 400);
		}
		const personId = c.get("personId");
		const name = `people/${personId}/${crypto.randomUUID()}.jpg`;
		await c.env.PHOTOS.put(name, photo);
		await changePhoto(c, personId, name);
		return c.json(await profileOf(c.env.DB, personId));
	},
);

accounts.delete("/me/photo", signedIn, async (c) => {
	await changePhoto(c, c.get("personId"), null);
	return c.json(await profileOf(c.env.DB, c.get("personId")));
});

async function changePhoto(c: Context<SignedIn>, personId: string, name: string | null) {
	const old = await photoOf(c.env.DB, personId);
	await c.env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(name, personId).run();
	if (old) {
		await c.env.PHOTOS.delete(old);
	}
}

async function photoOf(db: D1Database, personId: string) {
	return db.prepare("SELECT photo FROM people WHERE id = ?").bind(personId).first<string>("photo");
}

async function profileOf(db: D1Database, personId: string) {
	const [people, signIns] = await db.batch<Record<string, string | null>>([
		db.prepare("SELECT id, name, photo FROM people WHERE id = ?").bind(personId),
		db
			.prepare("SELECT provider FROM sign_ins WHERE person_id = ? ORDER BY provider")
			.bind(personId),
	]);
	const person = people?.results[0];
	return {
		id: personId,
		name: person?.name ?? null,
		// Changes with the photo, so a phone knows when to fetch it again.
		photo: person?.photo ? await hashOf(person.photo) : null,
		signIns: signIns?.results.map(({ provider }) => provider) ?? [],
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
type Body = { provider?: unknown; token?: unknown; name?: unknown };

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

function isJpeg(file: Uint8Array) {
	return file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;
}
