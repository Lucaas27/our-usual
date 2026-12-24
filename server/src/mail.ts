/** The address people know. Mail to it is forwarded to the same inbox. */
const ourAddress = "tastediary@lucasgomes.dev";

type Mail = { subject: string; text: string; replyTo?: string };

/**
 * Sends an email to whoever looks after TasteDiary. The inbox is a secret, because this code is
 * public. Cloudflare only sends to inboxes that were confirmed by hand, so this can't write to
 * anyone else.
 */
export async function mailUs(env: Cloudflare.Env, { subject, text, replyTo }: Mail) {
	await env.EMAIL.send({
		from: { email: ourAddress, name: env.MAIL_NAME },
		to: env.CONTACT_INBOX,
		subject,
		text,
		...(replyTo && { replyTo }),
	});
}

/** Cloudflare's short name for the problem. What it says in full may hold an address. */
export const mailProblem = (error: unknown) =>
	`An email wasn’t sent: ${error instanceof Error && "code" in error ? String(error.code) : "unknown"}`;
