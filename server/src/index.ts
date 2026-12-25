import { Hono } from "hono";
import { accounts } from "./accounts.ts";
import { contact } from "./contact.ts";
import { diary } from "./diary.ts";
import { joinPage } from "./join-page.ts";
import { listEntries } from "./list-entries.ts";
import { listTalk } from "./list-talk.ts";
import { lists } from "./lists.ts";
import { notices } from "./notices.ts";
import { places } from "./places.ts";
import { privacyPage } from "./privacy-page.ts";
import { publicLists } from "./public-lists.ts";
import { safety } from "./safety.ts";
import { notTooOld } from "./too-old.ts";

const app = new Hono<{ Bindings: Cloudflare.Env }>();

app.use(notTooOld);

// Answers only when the database does too, so a deploy can check both at once.
app.get("/health", async (c) => {
	await c.env.DB.prepare("SELECT 1").first();
	return c.json({ ok: true });
});

app.route("/places", places);
app.route("/diary", diary);
app.route("/", joinPage);
app.route("/", privacyPage);
app.route("/", accounts);
app.route("/", lists);
app.route("/", listEntries);
app.route("/", listTalk);
app.route("/", publicLists);
app.route("/", safety);
app.route("/", contact);
app.route("/", notices);

app.notFound((c) => c.json({ error: "not_found" }, 404));

// The details go to our logs. The phone gets a plain answer with nothing private in it.
app.onError((error, c) => {
	console.error(error);
	return c.json({ error: "server_error" }, 500);
});

export default app;
