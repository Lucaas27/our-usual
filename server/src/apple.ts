import { decodeJwt, importPKCS8, SignJWT } from "jose";

const apple = "https://appleid.apple.com";

/**
 * Takes our app off someone's Apple account, which Apple asks for when an account is deleted. The
 * phone gets the code by asking them once more, or from a sign-in a moment ago. It works once, for
 * five minutes.
 */
export async function disconnectApple(env: Cloudflare.Env, subject: string, code: string) {
	const secret = await new SignJWT()
		.setProtectedHeader({ alg: "ES256", kid: env.APPLE_KEY_ID })
		.setIssuer(env.APPLE_TEAM_ID)
		.setSubject(env.APPLE_CLIENT_ID)
		.setAudience(apple)
		.setIssuedAt()
		.setExpirationTime("5m")
		.sign(await importPKCS8(env.APPLE_PRIVATE_KEY, "ES256"));
	const ask = async (path: string, fields: Record<string, string>) => {
		const response = await fetch(`${apple}${path}`, {
			method: "POST",
			body: new URLSearchParams({
				client_id: env.APPLE_CLIENT_ID,
				client_secret: secret,
				...fields,
			}),
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) {
			throw new Error(`Apple refused ${path}: ${await reason(response)}`);
		}
		return response;
	};

	const tokens: unknown = await (
		await ask("/auth/token", { grant_type: "authorization_code", code })
	).json();
	if (!areTokens(tokens)) {
		throw new Error("Apple gave no tokens");
	}
	// The phone may be signed in to someone else's Apple account by now. Theirs must stay connected.
	if (decodeJwt(tokens.id_token).sub !== subject) {
		throw new Error("The code is for another Apple account");
	}
	await ask("/auth/revoke", { token: tokens.refresh_token, token_type_hint: "refresh_token" });
}

/** Apple's own short name for the problem, such as invalid_grant. Never anything about a person. */
async function reason(response: Response) {
	const answer: unknown = await response.json().catch(() => undefined);
	const isNamed = typeof answer === "object" && answer !== null && "error" in answer;
	return isNamed && typeof answer.error === "string" ? answer.error : String(response.status);
}

const areTokens = (value: unknown): value is { id_token: string; refresh_token: string } =>
	typeof value === "object" &&
	value !== null &&
	"id_token" in value &&
	typeof value.id_token === "string" &&
	"refresh_token" in value &&
	typeof value.refresh_token === "string";
