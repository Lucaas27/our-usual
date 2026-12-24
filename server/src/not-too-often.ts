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
