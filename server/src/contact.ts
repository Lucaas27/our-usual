import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { mailProblem, mailUs } from "./mail.ts";
import { callerOf } from "./not-too-often.ts";
import { noStore } from "./signed-in.ts";

const longestMessage = 4000;

/** The form in Settings. It works without an account, and nothing in it is kept here. */
export const contact = new Hono<{ Bindings: Cloudflare.Env }>();

contact.post("/contact", noStore, bodyLimit({ maxSize: 32 * 1024 }), async (c) => {
	const sent = messageFrom(await c.req.json().catch(() => undefined));
	if (!sent) {
		return c.json({ error: "invalid_message" }, 400);
	}
	// A few for each address, and not many in all, so that nobody can bury the inbox. One after the
	// other, so that what the first turns down doesn't use up everyone's.
	const mayWrite =
		(await isWithin(c.env.CONTACT_LIMIT, callerOf(c))) &&
		(await isWithin(c.env.CONTACT_LIMIT_IN_ALL, "everyone"));
	if (!mayWrite) {
		return c.json({ error: "too_many_tries" }, 429);
	}
	const { message, email, version, system } = sent;
	try {
		await mailUs(c.env, {
			subject: "A message from the app",
			text: `${message}\n\n--\nFrom ${email}. Replying to this email answers them.\nTasteDiary ${version}, iOS ${system}`,
			replyTo: email,
		});
	} catch (error) {
		console.error(mailProblem(error));
		return c.json({ error: "not_sent" }, 502);
	}
	return c.body(null, 204);
});

const isWithin = async (limit: RateLimit, key: string) => (await limit.limit({ key })).success;

type Sent = { message?: unknown; email?: unknown; version?: unknown; system?: unknown };

function messageFrom(body: unknown) {
	const { message, email, version, system }: Sent =
		typeof body === "object" && body !== null ? { ...body } : {};
	const words = typeof message === "string" ? message.trim() : "";
	const address = typeof email === "string" ? email.trim() : "";
	if (
		!words ||
		words.length > longestMessage ||
		address.length > 254 ||
		!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(address)
	) {
		return undefined;
	}
	return { message: words, email: address, version: number(version), system: number(system) };
}

/** A version, such as 1.21.0. */
const number = (value: unknown) =>
	typeof value === "string" && /^[\d.]{1,20}$/.test(value) ? value : "unknown";
