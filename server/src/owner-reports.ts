import { Hono } from "hono";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteRemoved, saveHeld, saveHeldOf } from "./held.ts";
import { newKey } from "./keys.ts";
import { callerOf } from "./not-too-often.ts";
import {
	confirmPage,
	heldPage,
	hiddenPhotoPage,
	homePage,
	messagePage,
	photoPage,
	reportPage,
} from "./owner-page.ts";
import { isSealed, noteOfOwner, seal, settingsOf } from "./owner.ts";
import type { Settings } from "./owner.ts";
import { commands, didNotWork, hasWorked, stepsOf } from "./safety-actions.ts";
import type { Command, Query } from "./safety-actions.ts";
import {
	askedAgain,
	heldOf,
	holds,
	inDanger,
	reportsThat,
	waiting,
	withoutAccount,
} from "./safety-lists.ts";
import type { Row } from "./safety-lists.ts";

// The page where the owner handles reports, at an address of its own. What each button does and says is
// in `safety-actions.ts`, which the commands in `server/safety/` share.

type Private = {
	Bindings: Cloudflare.Env;
	Variables: { settings: Settings; note: string; nonce: string };
};
const desk = new Hono<Private>();

/** The answer to anything unknown, the same as the rest of the server gives. */
const nothingHere = (c: Context) => c.json({ error: "not_found" }, 404);

/**
 * Sends what arrives at the page's own address there, and nothing else. Until all of its settings are
 * there, no address is, so this server answers as if there were no such page.
 */
export const ownerReports: MiddlewareHandler<{ Bindings: Cloudflare.Env }> = async (c, next) => {
	const settings = settingsOf(c.env);
	const { hostname } = new URL(c.req.url);
	return settings && hostname.replace(/\.$/, "") === settings.address
		? desk.fetch(c.req.raw, c.env, c.executionCtx)
		: next();
};

/** Before anything else, for every address and method, also those that don't exist. */
desk.use(async (c, next) => {
	const settings = settingsOf(c.env);
	const { protocol } = new URL(c.req.url);
	if (!settings || protocol !== "https:") {
		return nothingHere(c);
	}
	// Checking a signature takes work, so nobody may ask for that without end.
	const { success } = await c.env.PAGE_LIMIT.limit({ key: `reports ${callerOf(c)}` });
	const note = success ? await noteOfOwner(c.req.raw, settings) : undefined;
	if (!note) {
		return nothingHere(c);
	}
	const nonce = newKey();
	c.set("settings", settings);
	c.set("note", note);
	c.set("nonce", nonce);
	await next();
	for (const [name, value] of Object.entries(headersOf(nonce, settings.team))) {
		c.header(name, value);
	}
});

const headersOf = (nonce: string, team: string) => ({
	"Content-Security-Policy": [
		"default-src 'none'",
		`style-src 'nonce-${nonce}'`,
		"img-src 'self' data:",
		"base-uri 'none'",
		// Access sends a form to its sign-in page when the time is up, and browsers count that too.
		`form-action 'self' ${team}`,
		"frame-ancestors 'none'",
	].join("; "),
	"Cache-Control": "no-store, no-transform",
	"Cross-Origin-Opener-Policy": "same-origin",
	"Cross-Origin-Resource-Policy": "same-origin",
	// Not "no-referrer": browsers then send "Origin: null" with our own forms too.
	"Referrer-Policy": "same-origin",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"X-Robots-Tag": "noindex",
});

desk.notFound((c) =>
	c.html(messagePage(c.get("nonce"), "Not found", "There is nothing here any more."), 404),
);
desk.onError((error, c) => {
	console.error(error);
	const nonce = c.get("nonce");
	return nonce
		? c.html(
				messagePage(nonce, "Something went wrong", "Nothing may have changed. Look at the report."),
				500,
			)
		: nothingHere(c);
});

const queryOf =
	(db: D1Database): Query =>
	async (steps) =>
		(await db.batch<Row>(steps.map(({ sql, params = [] }) => db.prepare(sql).bind(...params)))).map(
			({ results }) => results,
		);

desk.get("/", async (c) => {
	const [first = [], alone = [], photos = [], held = [], stopped = [], log = []] = await queryOf(
		c.env.DB,
	)([
		{ sql: waiting },
		{ sql: withoutAccount },
		{ sql: askedAgain },
		{ sql: holds },
		{
			sql: `SELECT people.name, for_good, since, (SELECT id FROM reports
					WHERE reports.person_id = people.id ORDER BY created_at DESC, id LIMIT 1) AS report_id
				FROM suspensions JOIN people ON people.id = person_id ORDER BY since DESC, people.id`,
		},
		{ sql: "SELECT action, about, done_at, via FROM safety_log ORDER BY id DESC LIMIT 10" },
	]);
	return c.html(
		homePage(c.get("nonce"), {
			waiting: first,
			withoutAccount: alone,
			photos,
			holds: held,
			stopped,
			log,
		}),
	);
});

const forReports = [
	"delete-comment",
	"take-out",
	"rename-list",
	"make-private",
	"remove-photo",
	"close",
	"hold",
	"sent",
	"release",
];
const forPeople = ["suspend", "ban", "lift"];
const forPhotos = ["show-photo", "keep-hidden"];

type Target = { name: string; command: Command; id: string };
/** Only what this page offers. The other commands stay commands. */
function targetsOf(names: Array<string>, id: string): Array<Target> {
	return names.flatMap((name) => {
		const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
		return command ? [{ name, command, id }] : [];
	});
}

/** Those that would do something now, by the same rule that asks for a yes. */
async function possible(query: Query, targets: Array<Target>) {
	if (targets.length === 0) {
		return [];
	}
	const found = await query(
		targets.map(({ command, id }) => ({ sql: command.look, params: [id] })),
	);
	return targets.flatMap(({ name, command }, index) => {
		const row = found[index]?.[0];
		return row && "will" in command.says(row) ? [name] : [];
	});
}

/** The report, and what is held of it. Either may be gone. */
async function findReport(query: Query, id: string) {
	const [[report] = [], [held] = [], log = []] = await query([
		{ sql: reportsThat("reports.id = ?1"), params: [id] },
		{ sql: `SELECT * FROM (${holds}) WHERE id = ?1`, params: [id] },
		{
			sql: "SELECT action, about, done_at, via FROM safety_log WHERE about = ?1 ORDER BY id DESC",
			params: [id],
		},
	]);
	const personId = report?.person_id;
	return {
		report,
		held,
		log,
		targets: [
			...targetsOf(forReports, id),
			...(typeof personId === "string" ? targetsOf(forPeople, personId) : []),
		],
	};
}

const photosOf = ({ photos }: Row) => (photos ? String(photos).split("\n") : []);

desk.get("/report/:id", async (c) => {
	const id = c.req.param("id");
	const query = queryOf(c.env.DB);
	const { report, held, log, targets } = await findReport(query, id);
	if (!report && !held) {
		return c.notFound();
	}
	return c.html(
		reportPage(c.get("nonce"), {
			id,
			report,
			held,
			log,
			can: await possible(query, targets),
			photos: report ? photosOf(report) : [],
			isGrave: c.req.query("steps") !== undefined,
		}),
	);
});

desk.get("/report/:id/held", async (c) => {
	const id = c.req.param("id");
	const [things = []] = await queryOf(c.env.DB)([{ sql: heldOf, params: [id] }]);
	return things.length > 0 ? c.html(heldPage(c.get("nonce"), id, things)) : c.notFound();
});

/** The file of a photo that was reported. Nothing if it must not be looked at. */
async function reportedPhoto(c: Context<Private>) {
	const id = c.req.param("id") ?? "";
	const nth = c.req.param("nth") ?? "";
	const { report } = await findReport(queryOf(c.env.DB), id);
	const name = report && /^\d{1,2}$/.test(nth) ? photosOf(report)[Number(nth)] : undefined;
	return report && name && report.reason !== inDanger && !report.is_unseen
		? { key: `people/${report.person_id}/reports/${id}/${name}` }
		: undefined;
}

/** The file of a hidden photo whose author asked us to look again, and only the one that was checked. */
async function askedPhoto(c: Context<Private>) {
	const row = await findPhoto(c);
	return row && !row.is_unseen ? { key: String(row.file), version: row.version } : undefined;
}
async function findPhoto(c: Context<Private>) {
	const [[row] = []] = await queryOf(c.env.DB)([
		{ sql: `SELECT * FROM (${askedAgain}) WHERE id = ?1`, params: [c.req.param("id") ?? ""] },
	]);
	return row;
}

desk.get("/report/:id/photos/:nth", async (c) =>
	(await reportedPhoto(c))
		? c.html(photoPage(c.get("nonce"), `/report/${c.req.param("id")}`, `${c.req.path}/file`))
		: c.notFound(),
);
desk.get("/photo/:id/view", async (c) => {
	const back = `/photo/${c.req.param("id")}`;
	return (await askedPhoto(c))
		? c.html(photoPage(c.get("nonce"), back, `${back}/file`))
		: c.notFound();
});

const file =
	(find: (c: Context<Private>) => Promise<{ key: string; version?: Row[string] } | undefined>) =>
	async (c: Context<Private>) => {
		// Only as a picture on our own page, never from another site or as an address someone was sent.
		const isOurs = c.req.header("Sec-Fetch-Site") === "same-origin";
		const found = isOurs ? await find(c) : undefined;
		const photo = found && (await c.env.PHOTOS.get(found.key));
		if (!photo || (found.version && found.version !== photo.version)) {
			return c.notFound();
		}
		return c.body(photo.body, 200, { "Content-Type": "image/jpeg" });
	};
desk.get("/report/:id/photos/:nth/file", file(reportedPhoto));
desk.get("/photo/:id/file", file(askedPhoto));

desk.get("/photo/:id", async (c) => {
	const row = await findPhoto(c);
	if (!row) {
		return c.notFound();
	}
	const can = await possible(queryOf(c.env.DB), targetsOf(namesFor(row), c.req.param("id")));
	return c.html(hiddenPhotoPage(c.get("nonce"), row, can));
});
/** Nobody can say that a photo is fine without looking at it. */
const namesFor = ({ is_unseen }: Row) => (is_unseen ? ["keep-hidden"] : forPhotos);

/** What the address asks for, if this page offers it for that report or photo. */
async function targetOf(c: Context<Private>) {
	const id = c.req.param("id") ?? "";
	const action = c.req.param("action") ?? "";
	if (c.req.path.startsWith("/photo/")) {
		const row = await findPhoto(c);
		return row && targetsOf(namesFor(row), id).find(({ name }) => name === action);
	}
	return (await findReport(queryOf(c.env.DB), id)).targets.find(({ name }) => name === action);
}

/** Asks before doing it, in the words that the command would use. */
async function confirm(c: Context<Private>, { name, command, id }: Target, problem?: string) {
	const back = c.req.path.replace(/\/do\/[^/]+$/, "");
	const [[found] = []] = await queryOf(c.env.DB)([{ sql: command.look, params: [id] }]);
	const answer = found ? command.says(found) : { cannot: "That is gone." };
	if ("cannot" in answer) {
		return c.html(messagePage(c.get("nonce"), "Nothing was changed", answer.cannot, back), 409);
	}
	const sealed = await seal(c.get("note"), whatIsAsked(name, id, found));
	return c.html(
		confirmPage(c.get("nonce"), {
			name,
			back,
			will: answer.will,
			seal: sealed,
			problem,
			wants: command.more?.wants,
		}),
		problem ? 409 : 200,
	);
}
/** All that the question was made from. If any of it changes, the yes no longer counts. */
const whatIsAsked = (name: string, id: string, found: Row | undefined) =>
	JSON.stringify([name, id, found]);

for (const path of ["/report/:id/do/:action", "/photo/:id/do/:action"]) {
	// Signing in again halfway comes back here without the yes, and so asks once more.
	desk.get(path, async (c) => {
		const target = await targetOf(c);
		return target ? confirm(c, target) : c.notFound();
	});
	desk.post(path, isFromHere, bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
		const target = await targetOf(c);
		if (!target) {
			return c.notFound();
		}
		const { name, command, id } = target;
		const { seal: given, more } = await c.req.parseBody();
		const query = queryOf(c.env.DB);
		const [[found] = []] = await query([{ sql: command.look, params: [id] }]);
		if (!(await isSealed(c.get("note"), whatIsAsked(name, id, found), given))) {
			return confirm(c, target, "Something changed since you opened this. Read it again.");
		}
		if (!found || "cannot" in command.says(found)) {
			return confirm(c, target);
		}
		const extra = typeof more === "string" ? more.trim() : "";
		if (command.more && !command.more.isGood.test(extra)) {
			return confirm(c, target, `Add ${command.more.wants}, without spaces.`);
		}
		const back = c.req.path.replace(/\/do\/[^/]+$/, "");
		const reportId = c.req.path.startsWith("/report/") ? c.req.param("id") : undefined;
		const steps = stepsOf(name, command, { id, more: extra, via: "page", reportId });
		if (!hasWorked(command, await query(steps))) {
			return c.html(messagePage(c.get("nonce"), "Nothing was changed", didNotWork, back), 409);
		}
		c.executionCtx.waitUntil(
			copyAndClear(c.env, name, found, c.req.param("id") ?? "").catch((error: unknown) =>
				console.error(error),
			),
		);
		// To the page itself, so that going back or reloading never does it twice.
		return c.redirect(back.startsWith("/photo/") ? "/" : back, 303);
	});
}

/** Another site could send the owner's browser here. */
async function isFromHere(c: Context<Private>, next: () => Promise<void>) {
	const from = c.req.header("Sec-Fetch-Site");
	const isOurs =
		c.req.header("Origin") === `https://${c.get("settings").address}` &&
		(from === undefined || from === "same-origin");
	if (!isOurs) {
		return c.html(
			messagePage(c.get("nonce"), "Nothing was changed", "Use the button on the page itself."),
			403,
		);
	}
	const { success } = await c.env.CHANGE_LIMIT.limit({ key: "reports page" });
	return success
		? next()
		: c.html(
				messagePage(c.get("nonce"), "Too many at once", "Wait a minute, then try again."),
				429,
			);
}

/** The files, at once. If this fails, the job that runs three times a day does it. */
async function copyAndClear(env: Cloudflare.Env, name: string, found: Row, reportId: string) {
	if (name === "hold" || name === "sent") {
		await saveHeldOf(env, reportId);
	}
	if (name === "remove-photo") {
		await saveHeld(env, String(found.person_id));
		await deleteRemoved(env);
	}
}
