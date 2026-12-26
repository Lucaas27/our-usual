import { createRemoteJWKSet, jwtVerify } from "jose";

// Who may open the page where reports are handled: one person, signed in with Cloudflare Access. Access
// stands in front of that address, and everything here is checked again for each request, so that a
// mistake in its settings opens nothing. See docs/adr/2026-12-26-reports-are-handled-on-a-page-of-their-own.md.

declare global {
	namespace Cloudflare {
		interface Env {
			/**
			 * All four are set by hand, only on the live server, and are not in cloudflare.config.ts, because
			 * a deploy fails when a secret named there isn't set. Without any one of them there is no page.
			 */
			/** Such as reports.example.com. The page answers there and nowhere else. */
			REPORTS_ADDRESS?: string;
			/** Such as https://team.cloudflareaccess.com. */
			ACCESS_TEAM?: string;
			/** The "Application Audience (AUD) Tag": which of the team's sign-in pages it must be. */
			ACCESS_APP?: string;
			/** The one email address that may come in. */
			OWNER_EMAIL?: string;
		}
	}
}

const shapes = {
	// It must begin with "reports.", so that a slip can never put the page where the app's own
	// address is, which would then stop answering the app.
	REPORTS_ADDRESS: /^reports(?:\.[a-z\d-]+){2,}$/,
	ACCESS_TEAM: /^https:\/\/[a-z\d-]+\.cloudflareaccess\.com$/,
	ACCESS_APP: /^[a-f\d]{64}$/,
	OWNER_EMAIL: /^[^\s@]+@[^\s@]+$/,
};

/** Nothing unless all of them are there and look right. */
export function settingsOf(env: Cloudflare.Env) {
	const read = (name: keyof typeof shapes) => {
		const value = env[name]?.trim() ?? "";
		return shapes[name].test(value) ? value : undefined;
	};
	const [address, team, audience, email] = [
		read("REPORTS_ADDRESS"),
		read("ACCESS_TEAM"),
		read("ACCESS_APP"),
		read("OWNER_EMAIL"),
	];
	return address && team && audience && email && !address.endsWith(".workers.dev")
		? { address, team, audience, email: email.toLowerCase() }
		: undefined;
}
export type Settings = NonNullable<ReturnType<typeof settingsOf>>;

/** For our own emails. Empty until the page is set up. */
export function reportsLink(env: Cloudflare.Env, path: string) {
	const settings = settingsOf(env);
	return settings ? `https://${settings.address}${path}` : "";
}

/** Each keeps the team's public keys in memory, and fetches them again when they change. */
const keysOf = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** Whatever Access is told, nobody stays signed in for longer. */
const longestStay = "24 hours";

/**
 * The signed note that Access adds to each request, if it is good and names the owner. Only the header
 * counts, because Access itself writes that one.
 */
export async function noteOfOwner(request: Request, { team, audience, email }: Settings) {
	const note = request.headers.get("Cf-Access-Jwt-Assertion");
	if (!note) {
		return undefined;
	}
	const keys = keysOf.get(team) ?? createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
	keysOf.set(team, keys);
	try {
		const { payload } = await jwtVerify(note, keys, {
			algorithms: ["RS256"],
			issuer: team,
			audience,
			requiredClaims: ["exp", "iat", "email"],
			maxTokenAge: longestStay,
			// The two clocks may differ a little.
			clockTolerance: 5,
		});
		return typeof payload.email === "string" && payload.email.toLowerCase() === email
			? note
			: undefined;
	} catch {
		// Wrong, old, or the keys can't be fetched. Whoever it is learns nothing, and nobody gets in.
		return undefined;
	}
}

const hmac = { name: "HMAC", hash: "SHA-256" };
const text = new TextEncoder();
const keyFrom = (note: string, use: "sign" | "verify") =>
	crypto.subtle.importKey("raw", text.encode(note), hmac, false, [use]);

/**
 * Goes in each form. It can only be made from the owner's own signed note, which no other site can
 * read, and only fits `what`: the action, and all that the owner was shown when asked to confirm it.
 */
export async function seal(note: string, what: string) {
	const signed = await crypto.subtle.sign(hmac, await keyFrom(note, "sign"), text.encode(what));
	return new Uint8Array(signed).toHex();
}

export async function isSealed(note: string, what: string, given: unknown) {
	return (
		typeof given === "string" &&
		/^[a-f\d]{64}$/.test(given) &&
		crypto.subtle.verify(
			hmac,
			await keyFrom(note, "verify"),
			Uint8Array.fromHex(given),
			text.encode(what),
		)
	);
}
