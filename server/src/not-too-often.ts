import type { MiddlewareHandler } from "hono";
import type { SignedIn } from "./signed-in.ts";

/** For what anyone can call, or could use to guess codes: one address may only try so often. */
export const notTooOften: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.SIGN_IN_LIMIT.limit({
		key: c.req.header("CF-Connecting-IP") ?? "unknown",
	});
	if (!success) {
		return c.json({ error: "too_many_tries" }, 429);
	}
	return next();
};

/**
 * For what other people see: one person may only change so much in a minute. It is far more than
 * anyone does by hand. Reading doesn't count, nor does saying what they have seen, because the phone
 * does that by itself.
 */
export const notTooMuch: MiddlewareHandler<SignedIn> = async (c, next) => {
	if (c.req.method === "GET" || /^\/lists\/[^/]+\/seen$/.test(c.req.path)) {
		return next();
	}
	const { success } = await c.env.CHANGE_LIMIT.limit({ key: c.get("personId") });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};

/** The phone sends 25 changes at a time, so even a long diary gets there in a few minutes. */
export const notTooManyChanges: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.CHANGE_LIMIT.limit({ key: `diary:${c.get("personId")}` });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};

export const notTooManyPhotos: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.PHOTO_LIMIT.limit({ key: c.get("personId") });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};
