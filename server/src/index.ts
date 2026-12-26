import { Hono } from "hono";
import { appLinks } from "./app-links.ts";
import { accounts, forgetDeleted } from "./accounts.ts";
import { contact } from "./contact.ts";
import { diary } from "./diary.ts";
import { clearHeld, saveHeld } from "./held.ts";
import { joinPage } from "./join-page.ts";
import { listEntries } from "./list-entries.ts";
import { listInterests } from "./list-interests.ts";
import { listTalk } from "./list-talk.ts";
import { lists } from "./lists.ts";
import { logProblem } from "./log.ts";
import { forgetCounts, notices } from "./notices.ts";
import { notTooManyPages } from "./not-too-often.ts";
import { isOurOwn, onlyWhatMayBeRecorded } from "./own-address.ts";
import { checkOnTime, everyMinute, photoChecks } from "./photo-checks.ts";
import { places } from "./places.ts";
import { privacyPage } from "./privacy-page.ts";
import { publicLists } from "./public-lists.ts";
import { clearHandled, remindUs, reports } from "./reports.ts";
import { rulesPage } from "./rules-page.ts";
import { safety } from "./safety.ts";
import { notTooOld } from "./too-old.ts";

const app = new Hono<{ Bindings: Cloudflare.Env }>();

// Browsers then never open these without encryption, whatever the link says. On our own address that
// is everything. On workers.dev it is the web pages.
const webPages = new Set(["/join", "/privacy", "/terms", "/rules"]);
app.use(async (c, next) => {
	await next();
	if (isOurOwn(c) || webPages.has(c.req.path)) {
		c.header("Strict-Transport-Security", "max-age=31536000");
	}
});

// Before the rest, so that nothing else ever answers what our own address may not be asked.
app.use(onlyWhatMayBeRecorded);
app.use(notTooOld);

// Answers only when the database and both places for files do too. A deploy asks once, and
// GitHub asks the live server every few minutes. See .github/workflows/live-server.yml.
// Nothing here is remembered from an earlier answer, so "ok" is always about now. The limit comes
// first, so that a flood from one address costs the database nothing.
app.get("/health", notTooManyPages, async (c) => {
	const [, places] = await Promise.all([
		c.env.DB.prepare("SELECT 1").first(),
		c.env.PLACES.head("current.json"),
		// There is no such photo. Being told so is enough to know that the bucket answers.
		c.env.PHOTOS.head("health"),
	]);
	if (!places) {
		throw new Error("The places bucket has no current version");
	}
	return c.json({ ok: true, version: c.env.VERSION.id }, 200, { "Cache-Control": "no-store" });
});

app.route("/places", places);
app.route("/diary", diary);
app.route("/", joinPage);
app.route("/", appLinks);
app.use("/privacy", notTooManyPages);
app.route("/", privacyPage);
app.use("/terms", notTooManyPages);
app.use("/rules", notTooManyPages);
app.route("/", rulesPage);
app.route("/", accounts);
app.route("/", lists);
app.route("/", listEntries);
app.route("/", listInterests);
app.route("/", listTalk);
app.route("/", publicLists);
app.route("/", safety);
app.route("/", reports);
app.route("/", photoChecks);
app.route("/", contact);
app.route("/", notices);

app.notFound((c) => c.json({ error: "not_found" }, 404));

// The details go to our logs. The phone gets a plain answer with nothing private in it.
app.onError((error, c) => {
	logProblem(c, error);
	return c.json({ error: "server_error" }, 500);
});

// `triggers` in cloudflare.config.ts says when.
const scheduled: ExportedHandlerScheduledHandler<Cloudflare.Env> = async (controller, env) => {
	if (controller.cron === everyMinute) {
		return checkOnTime(env, controller.scheduledTime);
	}
	await remindUs(env);
	// Before anything is cleared.
	await saveHeld(env);
	await clearHeld(env);
	await clearHandled(env);
	await env.DB.batch([forgetDeleted(env.DB), forgetCounts(env.DB)]);
};

export default Object.assign(app, { scheduled });
