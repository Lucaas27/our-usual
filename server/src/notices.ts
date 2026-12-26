import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sendToPhone } from "./apns.ts";
import type { Notice } from "./apns.ts";
import { mild } from "./mild-words.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const kinds = ["invitations", "comments", "reactions"] as const;
type Kind = (typeof kinds)[number];

/** In a day, from one person to another. After this many they know to look in the app. */
const mostFromOne = 20;
/** In a day, to one person from everyone, so that several people can't do it together. */
const mostToOne = 60;
/** A day begins at midnight, UTC. */
const today = "unixepoch() / 86400";

export const notices = new Hono<SignedIn>();

/** Where Apple finds this phone, and which notifications it wants. Wanting none forgets the phone. */
notices.put("/me/device", noStore, signedIn, bodyLimit({ maxSize: 1024 }), async (c) => {
	const sent = deviceFrom(await c.req.json().catch(() => undefined));
	if (!sent) {
		return c.json({ error: "invalid_device" }, 400);
	}
	const { token, wanted } = sent;
	// Someone else may have used this phone before, without the server hearing that they signed out. So
	// whoever knew a phone's address could stop its notifications, until its app next opens. The address
	// is long, and only that phone, Apple and we have it. Two accounts told on one phone would be worse.
	const forget = c.env.DB.prepare("DELETE FROM devices WHERE key_hash = ?1 OR token = ?2").bind(
		c.get("keyHash"),
		token,
	);
	const keep = c.env.DB.prepare(
		"INSERT INTO devices (key_hash, token, invitations, comments, reactions) VALUES (?, ?, ?, ?, ?)",
	).bind(c.get("keyHash"), token, ...wanted);
	await c.env.DB.batch(wanted.includes(1) ? [forget, keep] : [forget]);
	return c.body(null, 204);
});

type Device = { token?: unknown; invitations?: unknown; comments?: unknown; reactions?: unknown };

function deviceFrom(sent: unknown) {
	if (typeof sent !== "object" || sent === null) {
		return undefined;
	}
	const { token, ...rest }: Device = sent;
	return typeof token === "string" && /^[\da-f]{64,200}$/.test(token)
		? { token, wanted: kinds.map((kind) => (rest[kind] === true ? 1 : 0)) }
		: undefined;
}

/** Whether the person in `who` has a phone that wants this kind. */
export const wants = (kind: Kind, who: string) => `EXISTS (SELECT 1 FROM devices
	JOIN sessions ON sessions.key_hash = devices.key_hash
	WHERE sessions.person_id = ${who} AND devices.${kind} = 1)`;

type Told = {
	kind: Kind;
	list: string;
	/** Who did it. */
	from: string;
	to: string;
	/** What they did, after their name. */
	did: string;
	replaces?: string;
	opens?: Notice["opens"];
};

/** Lets go of the counts of earlier days. */
export const forgetCounts = (db: D1Database) =>
	db.prepare(`DELETE FROM notice_counts WHERE day < ${today}`);

/** Whether one more may go today, counting it if so. An invitation to the same list goes only once. */
async function isWithinDay(db: D1Database, { kind, list, from, to }: Told) {
	const [, counted] = await db.batch([
		forgetCounts(db),
		db
			.prepare(
				`INSERT INTO notice_counts (to_id, day, from_id, invited_to) SELECT ?1, ${today}, ?2, ?3
				WHERE (SELECT coalesce(sum(sent), 0) FROM notice_counts
						WHERE to_id = ?1 AND day = ${today} AND from_id = ?2) < ${mostFromOne}
					AND (SELECT coalesce(sum(sent), 0) FROM notice_counts
						WHERE to_id = ?1 AND day = ${today}) < ${mostToOne}
				ON CONFLICT DO UPDATE SET sent = sent + 1 WHERE invited_to = ''`,
			)
			.bind(to, from, kind === "invitations" ? list : ""),
	]);
	return (counted?.meta.changes ?? 0) > 0;
}

/**
 * Tells someone, on every phone of theirs that wants it, what another person did in a list. Whoever
 * calls this checks first that they may see it. A problem here must never spoil what was done.
 */
export async function tell(env: Cloudflare.Env, told: Told) {
	const { kind, list, from, to, did, ...more } = told;
	try {
		const { results: phones } = await env.DB.prepare(
			`SELECT devices.token FROM devices JOIN sessions ON sessions.key_hash = devices.key_hash
			WHERE sessions.person_id = ? AND devices.${kind} = 1`,
		)
			.bind(to)
			.all<{ token: string }>();
		// Taking a reaction away and giving it again mustn't make someone's phone buzz all day.
		if (
			!phones.length ||
			!(await env.NOTICE_LIMIT.limit({ key: `${kind} ${from} ${to}` })).success ||
			!(await isWithinDay(env.DB, told))
		) {
			return;
		}
		const about = await env.DB.prepare(
			`SELECT lists.name AS list, lists.audience, people.name AS person
			FROM lists JOIN people ON people.id = ?2 WHERE lists.id = ?1`,
		)
			.bind(list, from)
			.first<{ list: string; audience: string; person: string | null }>();
		if (!about) {
			return;
		}
		// Whoever is invited hasn't agreed to anything from this list yet.
		const isSoft = about.audience === "public" || kind === "invitations";
		const shown = isSoft ? mild : (text: string) => text;
		const notice: Notice = {
			title: shown(about.list),
			body: `${shown(about.person ?? "Someone")} ${did}`,
			thread: list,
			replaces: more.replaces,
			isQuiet: kind === "reactions",
			opens: { kind, list, ...more.opens },
		};
		await Promise.all(
			phones.map(async ({ token }) => {
				try {
					if (!(await sendToPhone(env, token, notice))) {
						await env.DB.prepare("DELETE FROM devices WHERE token = ?").bind(token).run();
					}
				} catch (error) {
					console.error(problemOf(error));
				}
			}),
		);
	} catch (error) {
		console.error(problemOf(error));
	}
}

/** Says what went wrong without an address of a phone, which a failed request can quote. */
export const problemOf = (error: unknown) =>
	`A notification wasn’t sent: ${error instanceof Error ? error.message.replaceAll(/[\da-f]{64,}/g, "…") : "unknown"}`;
