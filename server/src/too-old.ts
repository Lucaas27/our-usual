import type { MiddlewareHandler } from "hono";

// Lets us stop supporting old versions of the app, so that the server can change in ways they don't
// understand. The app shows a screen that asks for an update, and keeps the diary readable. How to
// raise the oldest one, and what always works, is in docs/old-versions.md.

/**
 * What someone can always do, however old their app: leave, take everything with them, or ask us.
 * Deleting an account starts with a code, to prove who they are.
 */
const always = new Set([
	"/sign-out",
	"/sign-in/code",
	"/me/delete",
	"/me/refuse-rules",
	"/contact",
	"/health",
]);

/** Whether it comes before the oldest one, where 1.9.0 comes before 1.10.0. */
const isBefore = (version: string, oldest: string) =>
	/^\d+\.\d+\.\d+$/.test(version) && version.localeCompare(oldest, "en", { numeric: true }) < 0;

/** Versions up to 1.23 don't say which they are, and can't show the screen, so they are let in. */
export const notTooOld: MiddlewareHandler<{ Bindings: Cloudflare.Env }> = async (c, next) => {
	const version = c.req.header("App-Version");
	if (version && !always.has(c.req.path) && isBefore(version, c.env.OLDEST_APP)) {
		return c.json({ error: "too_old" }, 426);
	}
	return next();
};
