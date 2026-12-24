import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import { hashOf, newKey } from "./keys.ts";

export type Provider = "apple" | "google";
export type Identity = { provider: Provider; subject: string };

const codeLasts = 10 * 60;

// Each keeps the provider's public keys in memory, and fetches them again when they change.
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

/** A code the phone passes to Apple or Google, who put it inside the token they sign. */
export async function newSignInCode(db: D1Database) {
	const code = newKey();
	await db.batch([
		db.prepare("DELETE FROM sign_in_codes WHERE expires_at <= unixepoch()"),
		db
			.prepare("INSERT INTO sign_in_codes (code_hash, expires_at) VALUES (?, unixepoch() + ?)")
			.bind(await hashOf(code), codeLasts),
	]);
	return code;
}

/** Who a token is about. Nothing if it is forged, old, for another app, or already used. */
export async function readToken(
	env: Cloudflare.Env,
	provider: Provider,
	token: string,
): Promise<Identity | undefined> {
	const claims = await verify(env, provider, token);
	if (
		!claims ||
		typeof claims.sub !== "string" ||
		!claims.sub ||
		typeof claims.nonce !== "string"
	) {
		return undefined;
	}
	// Deleting and checking in one step means that two requests can't both use a code.
	const used = await env.DB.prepare(
		"DELETE FROM sign_in_codes WHERE code_hash = ? AND expires_at > unixepoch() RETURNING 1",
	)
		.bind(await hashOf(claims.nonce))
		.first();
	return used ? { provider, subject: claims.sub } : undefined;
}

async function verify(env: Cloudflare.Env, provider: Provider, token: string) {
	try {
		const { payload } =
			provider === "apple"
				? await jwtVerify(token, appleKeys, {
						algorithms: ["RS256"],
						issuer: "https://appleid.apple.com",
						audience: env.APPLE_CLIENT_ID,
						requiredClaims: ["exp"],
					})
				: await jwtVerify(token, googleKeys, {
						algorithms: ["RS256"],
						issuer: ["https://accounts.google.com", "accounts.google.com"],
						audience: env.GOOGLE_CLIENT_ID,
						requiredClaims: ["exp"],
					});
		return payload;
	} catch (error) {
		if (isBadToken(error)) {
			return undefined;
		}
		// Apple or Google couldn't be reached. That's our problem to report, not a bad token.
		throw error;
	}
}

/** What jose calls a token that is wrong, as opposed to keys that couldn't be fetched. */
const badTokenCodes = new Set<unknown>([
	errors.JWTClaimValidationFailed.code,
	errors.JWTExpired.code,
	errors.JWTInvalid.code,
	errors.JWSInvalid.code,
	errors.JWSSignatureVerificationFailed.code,
	errors.JOSEAlgNotAllowed.code,
	errors.JOSENotSupported.code,
	errors.JWKSNoMatchingKey.code,
]);

function isBadToken(error: unknown) {
	return (
		typeof error === "object" && error !== null && "code" in error && badTokenCodes.has(error.code)
	);
}
