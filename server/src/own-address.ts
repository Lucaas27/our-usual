import type { Context, MiddlewareHandler } from "hono";

// The server answers at two addresses: our own, tastediary.lucasgomes.dev, and the workers.dev one
// that versions of the app up to 1.24 use for everything. On our own, Cloudflare keeps the address of
// each request for up to 31 days, with the internet address it came from. So nothing that says where
// someone is, or that lets someone in, may be part of an address there. See
// docs/adr/2026-12-26-our-own-address-and-what-stays-off-it.md.

/** Any other name on our domain counts too, in case it ever leads here. */
export const isOurOwn = (c: Context) =>
	/(?:^|\.)lucasgomes\.dev\.?$/i.test(new URL(c.req.url).hostname);

/** Whether the request's address would name a map square, a town, a real place or an invitation. */
function saysTooMuch({ method, path }: { method: string; path: string }) {
	return (
		/^\/places(?:\/|$)/.test(path) ||
		(path.startsWith("/invitations/") && !/^\/invitations\/(?:look|join)$/.test(path)) ||
		path === "/public/lists" ||
		(path === "/public/dishes" && method !== "POST")
	);
}

/**
 * Turns those down on our own address, so that a mistake in the app shows at once and is never
 * shipped. Nothing is logged, because the address is the private part.
 */
export const onlyWhatMayBeRecorded: MiddlewareHandler<{ Bindings: Cloudflare.Env }> = async (
	c,
	next,
) =>
	isOurOwn(c) && saysTooMuch(c.req)
		? c.json({ error: "wrong_address" }, 404, { "Cache-Control": "no-store" })
		: next();
