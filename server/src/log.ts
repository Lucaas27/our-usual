import type { Context } from "hono";

/**
 * Addresses that hold something private: a working invitation, where someone searched, or a place
 * they are writing about. Cloudflare may add a request's address to a line that we log.
 */
const isPrivate = /^\/(?:invitations\/.+|public\/(?:lists|dishes))$/;

/**
 * Logs what went wrong with a request, for us to look at. For the private addresses it logs nothing,
 * as `places.ts` does. When the database is down, every other address says so.
 */
export function logProblem(c: Context, error: unknown) {
	if (!isPrivate.test(c.req.path)) {
		console.error(error);
	}
}
