import { importPKCS8, SignJWT } from "jose";

export type Notice = {
	title: string;
	body: string;
	/** Notices with the same one are shown together. */
	thread: string;
	/** A later notice with the same one takes the place of the earlier. */
	replaces?: string;
	isQuiet?: boolean;
	/** What the app needs to open the right screen. */
	opens: Record<string, string | boolean>;
};

// Apple wants the same pass used for at least 20 minutes, and refuses one older than an hour.
const passLasts = 40 * 60 * 1000;
let pass: { value: string; madeAt: number } | undefined;

async function currentPass(env: Cloudflare.Env) {
	if (!pass || Date.now() - pass.madeAt > passLasts) {
		const value = await new SignJWT()
			.setProtectedHeader({ alg: "ES256", kid: env.APNS_KEY_ID })
			.setIssuer(env.APPLE_TEAM_ID)
			.setIssuedAt()
			.sign(await importPKCS8(env.APNS_PRIVATE_KEY, "ES256"));
		pass = { value, madeAt: Date.now() };
	}
	return pass.value;
}

/** The phone took the app off, or the address was never right. Apple asks us not to try again. */
const gone = new Set(["Unregistered", "ExpiredToken", "BadDeviceToken", "DeviceTokenNotForTopic"]);

/** Hands a notice to Apple for one phone. Says whether that phone can still get them. */
export async function sendToPhone(env: Cloudflare.Env, token: string, notice: Notice) {
	const response = await fetch(`https://${env.APNS_HOST}/3/device/${token}`, {
		method: "POST",
		headers: {
			Authorization: `bearer ${await currentPass(env)}`,
			"apns-topic": env.APPLE_CLIENT_ID,
			"apns-push-type": "alert",
			// Old news isn't worth hearing when a phone comes back on after days.
			"apns-expiration": String(Math.floor(Date.now() / 1000) + 24 * 60 * 60),
			...(notice.replaces && { "apns-collapse-id": notice.replaces }),
		},
		body: JSON.stringify({
			aps: {
				alert: { title: notice.title, body: notice.body },
				"thread-id": notice.thread,
				...(!notice.isQuiet && { sound: "default" }),
			},
			// expo-notifications gives the app what is under this name.
			body: notice.opens,
		}),
		signal: AbortSignal.timeout(10_000),
	});
	if (response.ok) {
		return true;
	}
	const reason = await reasonFrom(response);
	if (gone.has(reason)) {
		return false;
	}
	throw new Error(`Apple refused a notification: ${reason}`);
}

/** Apple's own short name for the problem, such as BadDeviceToken. */
async function reasonFrom(response: Response) {
	const answer: unknown = await response.json().catch(() => undefined);
	const isNamed = typeof answer === "object" && answer !== null && "reason" in answer;
	return isNamed && typeof answer.reason === "string" ? answer.reason : String(response.status);
}
