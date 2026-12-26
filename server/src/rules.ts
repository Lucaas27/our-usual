import type { Context } from "hono";
import { rulesVersion } from "./rules-page.ts";
import type { SignedIn } from "./signed-in.ts";

// What someone can't do before they accept the rules of use: make a list public, add to a public
// one, show their visits in it, or comment or react there. Their own diary never depends on it.

/** Whether the person in `who` accepted the rules as they are now. */
export const hasAccepted = (who: string) => `EXISTS (SELECT 1 FROM people AS reader
	WHERE reader.id = ${who} AND reader.rules_version = '${rulesVersion}')`;

/**
 * Whether the app can show the rules. A version from before them can't ask, and everything would look
 * broken in it, so it is let through. See docs/old-versions.md.
 */
export const canAcceptRules = (c: Context) => c.req.header("Can-Accept-Rules") === "yes";

/** Whether person ?1 has to accept the rules first. */
export async function mustAcceptRules(c: Context<SignedIn>) {
	if (!canAcceptRules(c)) {
		return false;
	}
	const accepted = await c.env.DB.prepare(`SELECT 1 WHERE ${hasAccepted("?1")}`)
		.bind(c.get("personId"))
		.first();
	return accepted === null;
}

export const rulesFirst = (c: Context) => c.json({ error: "rules_first" }, 403);
