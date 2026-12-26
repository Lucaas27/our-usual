import type { Context, MiddlewareHandler } from "hono";
import type { SignedIn } from "./signed-in.ts";

/**
 * Whom to count a call against. One home or phone has a whole /64 of IPv6 addresses, the first four
 * of the eight parts, and could use a new one for each call. Never log or keep what this gives.
 */
export function callerOf(c: Context) {
	const address = c.req.header("CF-Connecting-IP") ?? "unknown";
	const old = /^::ffff:([\d.]+)$/i.exec(address)?.[1];
	if (old || !address.includes(":")) {
		return old ?? address;
	}
	// "::" stands for as many zeros as are missing.
	const [start = [], end = []] = address
		.toLowerCase()
		.split("::")
		.map((side) => side.split(":").filter(Boolean));
	const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
	const network = [...start, ...zeros, ...end].slice(0, 4);
	return network.map((part) => part.replace(/^0+(?=.)/, "")).join(":");
}

/** For what anyone can call, or could use to guess codes: one address may only try so often. */
export const notTooOften: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.SIGN_IN_LIMIT.limit({ key: callerOf(c) });
	if (!success) {
		return c.json({ error: "too_many_tries" }, 429);
	}
	return next();
};

/** Each code is written to the database for whoever asks, so it has a lower limit of its own. */
export const notTooManyCodes: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.SIGN_IN_CODE_LIMIT.limit({ key: callerOf(c) });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};

/**
 * For what anyone may open without an account. If the count itself fails, the call goes through, and
 * nothing is logged, because the address of a place file says where someone is.
 */
const upTo =
	(limit: "PLACES_LIMIT" | "PAGE_LIMIT"): MiddlewareHandler<{ Bindings: Cloudflare.Env }> =>
	async (c, next) => {
		const key = limit === "PAGE_LIMIT" ? `${c.req.path} ${callerOf(c)}` : callerOf(c);
		const { success } = await c.env[limit].limit({ key }).catch(() => ({ success: true }));
		return success
			? next()
			: c.json({ error: "too_many_tries" }, 429, { "Cache-Control": "no-store" });
	};

/** A move of the map asks for up to nine squares at once, and people can share an address. */
export const notTooManyPlaces = upTo("PLACES_LIMIT");
/** Each page has a count of its own. */
export const notTooManyPages = upTo("PAGE_LIMIT");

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

/**
 * For public lists and the people in them, so that no script can copy them all. The largest list
 * takes about 25 calls to read. Photos don't count: one screen shows dozens, and nobody can ask for one
 * without having read the list it is in.
 */
export const notTooMuchReading: MiddlewareHandler<SignedIn> = async (c, next) => {
	if (/\/people\/[^/]+\/(photo|visits\/[^/]+\/photos\/[^/]+)$/.test(c.req.path)) {
		return next();
	}
	const { success } = await c.env.READ_LIMIT.limit({ key: c.get("personId") });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};

/** The phone sends 25 changes at a time, so even a long diary gets there in a few minutes. */
export const notTooManyChanges: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.CHANGE_LIMIT.limit({ key: `diary:${c.get("personId")}` });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};

/** A photo of oneself. Apart from the diary's, so that a long diary on its way doesn't stop it. */
export const notTooManyFaces: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.CHANGE_LIMIT.limit({ key: `face:${c.get("personId")}` });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};

export const notTooManyPhotos: MiddlewareHandler<SignedIn> = async (c, next) => {
	const { success } = await c.env.PHOTO_LIMIT.limit({ key: c.get("personId") });
	return success ? next() : c.json({ error: "too_many_tries" }, 429);
};
