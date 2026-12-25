import type { MiddlewareHandler } from "hono";
import { hashOf } from "./keys.ts";

/** A phone that hasn't been used for this long has to sign in again. */
const sessionLasts = 365 * 24 * 60 * 60;
const aDay = 24 * 60 * 60;

export type SignedIn = {
	Bindings: Cloudflare.Env;
	Variables: { personId: string; keyHash: string };
};

// What these answer is private, so no cache on the way may keep it.
export const noStore: MiddlewareHandler = async (c, next) => {
	await next();
	c.header("Cache-Control", "no-store");
};

/**
 * What someone suspended can still change: their own diary, which nobody else sees meanwhile, how
 * they sign in, and whether they stay. Anything new is closed to them until it is added here.
 */
const staysOpen = /^\/(?:sign-out|me\/(?:delete|sign-ins|device)|diary\/.+)$/;

/** Lets a request through only with the key of a signed-in phone, and says whose it is. */
export const signedIn: MiddlewareHandler<SignedIn> = async (c, next) => {
	const key = /^Bearer ([\w-]{43})$/.exec(c.req.header("Authorization") ?? "")?.[1];
	const keyHash = key && (await hashOf(key));
	const session =
		keyHash &&
		(await c.env.DB.prepare(
			`SELECT person_id AS personId, last_used_at <= unixepoch() - ?2 AS isStale,
				EXISTS (SELECT 1 FROM suspensions WHERE person_id = sessions.person_id) AS isSuspended
			FROM sessions WHERE key_hash = ?1 AND last_used_at > unixepoch() - ?3`,
		)
			.bind(keyHash, aDay, sessionLasts)
			.first<{ personId: string; isStale: number; isSuspended: number }>());
	if (!keyHash || !session) {
		return c.json({ error: "signed_out" }, 401);
	}
	if (session.isStale) {
		// Only a note for later. When the database can't take writes, reading must still work.
		await c.env.DB.prepare("UPDATE sessions SET last_used_at = unixepoch() WHERE key_hash = ?")
			.bind(keyHash)
			.run()
			.catch((error: unknown) => console.error(error));
	}
	const isReading = c.req.method === "GET" || c.req.method === "HEAD";
	if (session.isSuspended && !isReading && !staysOpen.test(c.req.path)) {
		// An older app says that something went wrong, and doesn't try again by itself.
		return c.json({ error: "suspended" }, 403);
	}
	c.set("personId", session.personId);
	c.set("keyHash", keyHash);
	return next();
};

export function isJpeg(file: Uint8Array) {
	return file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;
}
