import type { Identity } from "./identity.ts";

declare global {
	namespace Cloudflare {
		interface Env {
			/**
			 * Scrambles the sign-ins of banned people. It isn't in cloudflare.config.ts, because a deploy
			 * fails when a secret named there isn't set. Without it, a ban ends when the account is deleted.
			 */
			BAN_KEY?: string;
		}
	}
}

/**
 * What we keep of a banned person's sign-in. The key makes it useless to anyone who only has the
 * database: they can't try out codes from Apple or Google to see whose it was.
 */
async function scramble(key: string, { provider, subject }: Identity) {
	const text = new TextEncoder();
	const hmac = { name: "HMAC", hash: "SHA-256" };
	const secret = await crypto.subtle.importKey("raw", text.encode(key), hmac, false, ["sign"]);
	const hash = await crypto.subtle.sign(hmac, secret, text.encode(`${provider} ${subject}`));
	return new Uint8Array(hash).toHex();
}

/** Whether this sign-in belonged to someone we banned, who then deleted their account. */
export async function isBanned(env: Cloudflare.Env, identity: Identity) {
	if (!env.BAN_KEY) {
		return false;
	}
	const found = await env.DB.prepare("SELECT 1 FROM banned_sign_ins WHERE hash = ?")
		.bind(await scramble(env.BAN_KEY, identity))
		.first();
	return found !== null;
}

/**
 * Steps that keep someone's sign-ins out, if they are banned. Run them together with deleting the
 * account, and before it. For anyone else they keep nothing, nor when `onlyIf` doesn't hold for their
 * row in `people`.
 */
export async function keepOut(env: Cloudflare.Env, personId: string, onlyIf = "1") {
	const { results } = await env.DB.prepare(
		`SELECT provider, subject FROM sign_ins WHERE person_id = ?1 AND EXISTS (
			SELECT 1 FROM suspensions WHERE person_id = ?1 AND for_good = 1)`,
	)
		.bind(personId)
		.all<Identity>();
	const key = env.BAN_KEY;
	if (!key) {
		if (results.length > 0) {
			console.error("Someone banned can come back, because BAN_KEY isn’t set");
		}
		return [];
	}
	return Promise.all(
		results.map(async (identity) =>
			env.DB.prepare(
				`INSERT INTO banned_sign_ins (hash) SELECT ?1 FROM people WHERE id = ?2 AND ${onlyIf}
					AND EXISTS (SELECT 1 FROM suspensions WHERE person_id = ?2 AND for_good = 1)
				ON CONFLICT DO NOTHING`,
			).bind(await scramble(key, identity), personId),
		),
	);
}
