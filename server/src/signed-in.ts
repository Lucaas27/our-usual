import type { Context, MiddlewareHandler } from "hono";
import { hashOf } from "./keys.ts";
import { logProblem } from "./log.ts";

/** A phone that hasn't been used for this long has to sign in again. */
export const sessionLasts = 365 * 24 * 60 * 60;
export const aDay = 24 * 60 * 60;

export type SignedIn = {
	Bindings: Cloudflare.Env;
	/** `mustProve` is whether this phone has to show a new sign-in before what can't be undone. */
	Variables: { personId: string; keyHash: string; mustProve: boolean };
};

// What these answer is private, so no cache on the way may keep it.
export const noStore: MiddlewareHandler = async (c, next) => {
	await next();
	c.header("Cache-Control", "no-store");
};

/**
 * What someone suspended can still change: their own diary, which nobody else sees meanwhile, how
 * they sign in and where, their answer to the terms, and whether they stay. Anything new is closed
 * to them until it is added here.
 */
const staysOpen =
	/^\/(?:sign-out(?:\/others)?|me\/(?:delete|sign-ins|device|devices\/\w+|rules|refuse-rules)|diary\/.+)$/;

/** These read too. What they ask for is private, so it comes in a body and not in the address. */
const readsWithBody = new Set(["/public/lists/search", "/public/dishes"]);

/**
 * Whether this version of the app can ask someone to sign in again. Older ones don't say so, and must
 * still be able to delete an account. See docs/old-versions.md.
 */
export const canProve = (c: Context) => c.req.header("Can-Prove") === "yes";

/** What the device calls its model, such as iPhone 17. Older versions of the app don't say. */
export const modelOf = (c: Context) =>
	/^[ -~]{1,60}$/.exec(c.req.header("Device-Model")?.trim() ?? "")?.[0] ?? null;

/**
 * Lets a request through only with the key of a signed-in phone, and says whose it is. Every file with
 * private routes asks for this itself, so that none depends on another. Only the first of them in a
 * request looks the key up, because nothing else ever sets `keyHash`.
 */
export const signedIn: MiddlewareHandler<SignedIn> = async (c, next) => {
	if (c.get("keyHash")) {
		return next();
	}
	const key = /^Bearer ([\w-]{43})$/.exec(c.req.header("Authorization") ?? "")?.[1];
	const keyHash = key && (await hashOf(key));
	const session =
		keyHash &&
		(await c.env.DB.prepare(
			`SELECT person_id AS personId, must_prove AS mustProve,
				last_used_at < unixepoch('now', 'start of day') AS isStale, model,
				EXISTS (SELECT 1 FROM suspensions WHERE person_id = sessions.person_id) AS isSuspended
			FROM sessions WHERE key_hash = ?1 AND last_used_at > unixepoch() - ?2`,
		)
			.bind(keyHash, sessionLasts)
			.first<{
				personId: string;
				mustProve: number;
				isStale: number;
				model: string | null;
				isSuspended: number;
			}>());
	if (!keyHash || !session) {
		// Versions that know the reason erase the diary, so only its owner deleting the account may
		// ever give it. Older ones read the error alone, and keep what they have.
		const isDeleted = keyHash && (await wasDeleted(c.env.DB, keyHash));
		return c.json({ error: "signed_out", ...(isDeleted && { why: "account_deleted" }) }, 401);
	}
	const mustProve = session.mustProve === 1 || canProve(c);
	const model = modelOf(c) ?? session.model;
	// Once a day is enough, because Settings shows only the day.
	if (session.isStale || model !== session.model || mustProve !== (session.mustProve === 1)) {
		// Only a note for later. When the database can't take writes, reading must still work.
		await c.env.DB.prepare(
			"UPDATE sessions SET last_used_at = unixepoch(), must_prove = ?, model = ? WHERE key_hash = ?",
		)
			.bind(Number(mustProve), model, keyHash)
			.run()
			.catch((error: unknown) => logProblem(c, error));
	}
	const isReading =
		c.req.method === "GET" || c.req.method === "HEAD" || readsWithBody.has(c.req.path);
	if (session.isSuspended && !isReading && !staysOpen.test(c.req.path)) {
		// An older app says that something went wrong, and doesn't try again by itself.
		return c.json({ error: "suspended" }, 403);
	}
	c.set("personId", session.personId);
	c.set("keyHash", keyHash);
	c.set("mustProve", mustProve);
	return next();
};

async function wasDeleted(db: D1Database, keyHash: string) {
	const found = await db
		.prepare("SELECT 1 FROM deleted_sessions WHERE key_hash = ? AND expires_at > unixepoch()")
		.bind(keyHash)
		.first();
	return found !== null;
}

/**
 * Whether a file starts and ends as a JPEG does, so that half a photo isn't kept as a whole one. Zeros
 * after the end are harmless, and some programs add them. What is in between isn't checked: it is only
 * ever served as a JPEG, so nothing would run it.
 */
export function isJpeg(file: Uint8Array) {
	const end = file.findLastIndex((byte) => byte !== 0);
	return (
		end > 3 &&
		file[0] === 0xff &&
		file[1] === 0xd8 &&
		file[2] === 0xff &&
		file[end - 1] === 0xff &&
		file[end] === 0xd9
	);
}
