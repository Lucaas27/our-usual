import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { settingsOf } from "../src/owner.ts";
import { join, mail, person, testEnv } from "./people.ts";
import type { Person } from "./people.ts";

const host = "https://reports.tastediary.example.com";
const team = "https://made-up.cloudflareaccess.com";
const audience = "ab".repeat(32);
const owner = "owner@example.com";
const settings = {
	REPORTS_ADDRESS: "reports.tastediary.example.com",
	ACCESS_TEAM: team,
	ACCESS_APP: audience,
	OWNER_EMAIL: owner,
};
const ready = { ...testEnv, ...settings };

const { privateKey, publicKey } = await generateKeyPair("RS256");
const stranger = await generateKeyPair("RS256");
const keys = { keys: [{ ...(await exportJWK(publicKey)), alg: "RS256", kid: "one" }] };

beforeEach(async () => {
	vi.restoreAllMocks();
	mail.mockReset().mockResolvedValue({ messageId: "m" });
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
		// Nothing else is ever fetched.
		String(input) === `${team}/cdn-cgi/access/certs`
			? Response.json(keys)
			: new Response(null, { status: 500 }),
	);
	await env.DB.batch(
		["reports", "held_reports", "safety_log", "suspensions", "removed_photos"].map((table) =>
			env.DB.prepare(`DELETE FROM ${table}`),
		),
	);
});

type Claims = Parameters<typeof signed>[0];
const now = () => Math.floor(Date.now() / 1000);
const signed = (claims: ConstructorParameters<typeof SignJWT>[0], key: CryptoKey) =>
	new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "one" }).sign(key);
/** A note as Access signs it, with what a test changes. A claim that is undefined is left out. */
const noteWith = (claims: Claims = {}, key: CryptoKey = privateKey) =>
	signed(
		{
			aud: [audience],
			iss: team,
			email: owner,
			type: "app",
			iat: now(),
			exp: now() + 3600,
			...claims,
		},
		key,
	);
const note = await noteWith();

let calls = 0;
type Options = {
	method?: string;
	from?: string;
	headers?: Record<string, string>;
	form?: Record<string, string>;
	on?: object;
	note?: string | null;
};
async function ask(
	path: string,
	{ method, from = host, headers = {}, form, on = ready, note: given = note }: Options = {},
) {
	const context = createExecutionContext();
	const response = await app.request(
		`${from}${path}`,
		{
			method: method ?? (form ? "POST" : "GET"),
			headers: {
				"CF-Connecting-IP": `owner-${(calls += 1)}`,
				...(given && { "Cf-Access-Jwt-Assertion": given }),
				...headers,
			},
			body: form && new URLSearchParams(form),
		},
		on,
		context,
	);
	await waitOnExecutionContext(context);
	return response;
}
const read = async (path: string) => {
	const response = await ask(path);
	expect(response.status).toBe(200);
	return response.text();
};

const ours = { Origin: host, "Sec-Fetch-Site": "same-origin" };
const sealIn = (page: string) => /name="seal" value="([a-f\d]{64})"/.exec(page)?.[1] ?? "";
/** Opens the question and says yes, as the owner would. */
async function press(path: string, more: Record<string, string> = {}) {
	const question = await read(path);
	const response = await ask(path, { form: { seal: sealIn(question), ...more }, headers: ours });
	return { question, status: response.status, to: response.headers.get("Location") };
}

const count = (table: string) =>
	env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");
const report = async (who: Person, body: object) => {
	const id = crypto.randomUUID();
	expect(await who.status("PUT", `/reports/${id}`, { reason: "unkind", ...body })).toBe(204);
	return id;
};

const nasty = `<script>alert(1)</script>"'><img src=x onerror=alert(2)>`;
/** Sam, who has a face, shares a visit and a comment with Alex, both full of code. */
async function shared() {
	const [alex, sam] = [await person("Alex"), await person(`Sam ${nasty}`)];
	const us = await sam.make("Us");
	await env.DB.prepare("UPDATE lists SET name = ? WHERE id = ?").bind(`Us ${nasty}`, us).run();
	expect(await join(alex, await sam.link(us))).toBe(200);
	const body = {
		place: { name: `Place ${nasty}` },
		dishes: [nasty],
		photos: ["p.jpg"],
		note: nasty,
		noteShared: true,
		lists: [us],
	};
	const changes = [{ id: "v", kind: "visit", changedAt: 1, body }];
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	await env.PHOTOS.put(`people/${sam.id}/visits/v/p.jpg`, "the visit");
	const face = `people/${sam.id}/face.jpg`;
	await env.PHOTOS.put(face, "the face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(face, sam.id).run();
	const comment = crypto.randomUUID();
	const path = `/lists/${us}/people/${sam.id}/entries/v/comments/${comment}`;
	expect(await sam.status("PUT", path, { words: nasty })).toBe(204);
	const visit = { personId: sam.id, listId: us, entryId: "v" };
	return { alex, sam, us, face, visit, comment: { ...visit, commentId: comment } };
}

const isHidden = async (response: Response) => {
	expect(response.status).toBe(404);
	expect(await response.text()).toBe('{"error":"not_found"}');
	expect(response.headers.get("Content-Security-Policy")).toBeNull();
};

// Ways in that must fail.

it("answers as if it weren't there while any setting is missing or looks wrong", async () => {
	expect((await ask("/")).status).toBe(200);
	for (const name of Object.keys(settings)) {
		for (const value of [undefined, "", " ", "x"]) {
			await isHidden(await ask("/", { on: { ...ready, [name]: value } }));
			await isHidden(await ask("/report/x", { on: { ...ready, [name]: value } }));
		}
	}
	// As the test server and every test but these run it.
	await isHidden(await ask("/", { on: testEnv }));
	expect(settingsOf(env)).toBeUndefined();
});

it("never takes over the app's own address by a slip in the settings", () => {
	const at = (REPORTS_ADDRESS: string) => settingsOf({ ...env, ...settings, REPORTS_ADDRESS });
	for (const wrong of [
		"tastediary.lucasgomes.dev",
		"tastediary.lucasggomees.workers.dev",
		"reports.lucasggomees.workers.dev",
		"https://reports.example.com",
		"reports",
	]) {
		expect(at(wrong)).toBeUndefined();
	}
	expect(at("reports.tastediary.lucasgomes.dev\n")).toMatchObject({
		address: "reports.tastediary.lucasgomes.dev",
	});
	const elsewhere = "https://made-up.cloudflareaccess.com.example.com";
	expect(settingsOf({ ...env, ...settings, ACCESS_TEAM: elsewhere })).toBeUndefined();
});

it.each<[string, () => Promise<string | null>]>([
	["no note", async () => null],
	["words that aren't a note", async () => "made.up.note"],
	["another key", async () => noteWith({}, stranger.privateKey)],
	["another app of the same team", async () => noteWith({ aud: ["cd".repeat(32)] })],
	["no app", async () => noteWith({ aud: undefined })],
	["another team", async () => noteWith({ iss: "https://other.cloudflareaccess.com" })],
	["a note that is over", async () => noteWith({ iat: now() - 7200, exp: now() - 60 })],
	["a note that never ends", async () => noteWith({ exp: undefined })],
	["a note from days ago", async () => noteWith({ iat: now() - 3 * 86_400 })],
	["a note without its time", async () => noteWith({ iat: undefined })],
	["a note for later", async () => noteWith({ nbf: now() + 600 })],
	["someone else", async () => noteWith({ email: "someone@example.com" })],
	["an address that only begins the same", async () => noteWith({ email: `${owner}.evil.com` })],
	["several addresses", async () => noteWith({ email: [owner] })],
	["a service without an address", async () => noteWith({ email: undefined, common_name: "x" })],
	[
		"a note without a signature",
		async () => {
			const [, claims] = note.split(".");
			return `${btoa('{"alg":"none"}').replaceAll("=", "")}.${claims}.`;
		},
	],
	[
		"our public key used as a password",
		async () =>
			new SignJWT({ email: owner })
				.setProtectedHeader({ alg: "HS256", kid: "one" })
				.setIssuer(team)
				.setAudience(audience)
				.setIssuedAt()
				.setExpirationTime("1h")
				.sign(new TextEncoder().encode(JSON.stringify(keys.keys[0]))),
	],
])("lets nobody in with %s", async (_, make) => {
	const { alex, sam, visit } = await shared();
	const id = await report(alex, visit);
	const given = await make();
	for (const path of ["/", `/report/${id}`, `/report/${id}/held`, `/report/${id}/photos/0/file`]) {
		await isHidden(await ask(path, { note: given, headers: ours }));
	}
	for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
		await isHidden(await ask(`/report/${id}/do/ban`, { method, note: given, headers: ours }));
	}
	expect((await ask("/", { method: "HEAD", note: given })).status).toBe(404);
	expect(await count("suspensions")).toBe(0);
	expect(await sam.status("GET", "/me")).toBe(200);
});

it("takes the note only from the header that Access writes", async () => {
	await isHidden(await ask("/", { note: null, headers: { Cookie: `CF_Authorization=${note}` } }));
	await isHidden(await ask(`/?token=${note}`, { note: null }));
	await isHidden(await ask("/", { note: null, headers: { Authorization: `Bearer ${note}` } }));
	const known = { "Cf-Access-Authenticated-User-Email": owner };
	await isHidden(await ask("/", { note: null, headers: known }));
});

it("lets nobody in when the team's keys can't be fetched", async () => {
	const other = "https://other-team.cloudflareaccess.com";
	vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
	const on = { ...ready, ACCESS_TEAM: other };
	await isHidden(await ask("/", { on, note: await noteWith({ iss: other }) }));
});

it("isn't at any other address of the server, even for the owner", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	for (const from of [
		"https://tastediary.lucasgomes.dev",
		"https://tastediary.lucasggomees.workers.dev",
		"https://reports.tastediary.example.com.evil.com",
		"https://x.reports.tastediary.example.com",
		"http://reports.tastediary.example.com",
	]) {
		for (const path of ["/", `/report/${id}`, `/report/${id}/do/ban`]) {
			await isHidden(
				await ask(path, { from, headers: { "X-Forwarded-Host": new URL(host).hostname } }),
			);
		}
	}
});

it("answers nothing of the app at its own address", async () => {
	const { sam } = await shared();
	for (const path of ["/me", "/lists", "/privacy", "/health", "/places/current"]) {
		const headers = { Authorization: `Bearer ${sam.key}` };
		await isHidden(await ask(path, { note: null, headers }));
		expect((await ask(path, { headers })).status).toBe(404);
	}
});

it("does nothing that another site asks for", async () => {
	const { alex, sam, visit } = await shared();
	const id = await report(alex, visit);
	const path = `/report/${id}/do/ban`;
	const seal = sealIn(await read(path));
	expect(seal).not.toBe("");
	for (const headers of new Array<Record<string, string>>(
		{},
		{ Origin: "null" },
		{ Origin: "https://evil.example" },
		{ Origin: "https://tastediary.lucasgomes.dev", "Sec-Fetch-Site": "same-site" },
		{ Origin: "http://reports.tastediary.example.com" },
		{ Origin: host, "Sec-Fetch-Site": "cross-site" },
		{ "Sec-Fetch-Site": "same-origin" },
	)) {
		expect((await ask(path, { form: { seal }, headers })).status).toBe(403);
	}
	const other = await noteWith({ jti: "another day" });
	const theirSeal = sealIn(await (await ask(path, { note: other })).text());
	const forClose = sealIn(await read(`/report/${id}/do/close`));
	for (const wrong of ["", "0".repeat(64), theirSeal, forClose]) {
		expect((await ask(path, { form: { seal: wrong }, headers: ours })).status).toBe(409);
	}
	expect((await ask(path, { form: {}, headers: ours })).status).toBe(409);
	// Opening an address never does anything.
	await read(path);
	expect((await ask(`${path}?seal=${seal}`)).status).toBe(200);
	expect(await sam.status("GET", "/lists")).toBe(200);
	expect([await count("suspensions"), await count("safety_log")]).toEqual([0, 0]);
	expect((await ask(path, { form: { seal }, headers: ours })).status).toBe(303);
	expect(await count("suspensions")).toBe(1);
});

it("asks again when what it said has changed in the meantime", async () => {
	const { alex, us, sam } = await shared();
	const id = await report(alex, { personId: sam.id, listId: us });
	const path = `/report/${id}/do/rename-list`;
	const seal = sealIn(await read(path));
	await env.DB.prepare("UPDATE lists SET name = 'Fine now' WHERE id = ?").bind(us).run();
	const again = await ask(path, { form: { seal }, headers: ours });
	expect(again.status).toBe(409);
	const text = await again.text();
	expect(text).toContain("Something changed");
	expect(text).toContain("Fine now");
	expect(await env.DB.prepare("SELECT name FROM lists WHERE id = ?").bind(us).first("name")).toBe(
		"Fine now",
	);
	expect((await ask(path, { form: { seal: sealIn(text) }, headers: ours })).status).toBe(303);
});

it("offers only what is on its own list of actions", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	for (const name of ["check-photos", "let-back", "constructor", "__proto__", "nothing"]) {
		expect((await ask(`/report/${id}/do/${name}`)).status).toBe(404);
		expect((await ask(`/photo/${id}/do/${name}`)).status).toBe(404);
	}
	expect((await ask("/report/none/do/close")).status).toBe(409);
	expect((await ask("/report/none")).status).toBe(404);
	expect((await ask(`/report/${id}/do/delete-comment`)).status).toBe(409);
});

it("tells browsers to run nothing, keep nothing and put it in no frame", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	for (const path of ["/", `/report/${id}`, "/nothing", `/report/${id}/do/ban`]) {
		const { headers } = await ask(path);
		const policy = headers.get("Content-Security-Policy") ?? "";
		expect(policy).toMatch(/^default-src 'none'; style-src 'nonce-[\w-]{43}'; /);
		expect(policy).not.toContain("script");
		expect(policy).not.toContain("unsafe");
		expect(policy).toContain(`form-action 'self' ${team}; frame-ancestors 'none'`);
		expect(headers.get("Cache-Control")).toContain("no-store");
		expect(headers.get("X-Frame-Options")).toBe("DENY");
		expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(headers.get("Referrer-Policy")).toBe("same-origin");
	}
});

it("stops counting signatures for one address that never stops asking", async () => {
	const headers = { "CF-Connecting-IP": "flood" };
	const statuses: Array<number> = [];
	for (let turn = 0; turn < 70; turn += 1) {
		statuses.push((await ask("/", { headers })).status);
	}
	expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
	expect(statuses.at(-1)).toBe(404);
});

// What it does.

it("shows words as words, whatever is in them", async () => {
	const { alex, sam, us, visit, comment } = await shared();
	const details = `Look ${nasty} \u202E`;
	const about = [visit, comment, { personId: sam.id }, { personId: sam.id, listId: us }];
	const paths = ["/"];
	for (const one of about) {
		const id = await report(alex, { ...one, details });
		await press(`/report/${id}/do/hold`);
		paths.push(`/report/${id}`, `/report/${id}/held`);
		for (const name of ["delete-comment", "take-out", "rename-list", "suspend", "close"]) {
			paths.push(`/report/${id}/do/${name}`);
		}
	}
	for (const path of paths) {
		const text = await (await ask(path)).text();
		expect(text).not.toMatch(/<script|<img|\u202E/);
		expect(text).not.toContain(`"'>`);
	}
	expect(await read(paths[1] ?? "")).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
});

it("lists what waits, urgent first, and never says who sent it", async () => {
	expect(await read("/")).toContain("Nothing is waiting.");
	const { alex, sam, visit, comment } = await shared();
	const first = await report(alex, comment);
	const urgent = await report(alex, { ...visit, reason: "child_in_danger" });
	const text = await read("/");
	expect(text).toContain("2 waiting");
	expect(text.indexOf(urgent)).toBeLessThan(text.indexOf(first));
	expect(text).toContain("URGENT: a child may be in danger");
	expect(text).toContain("Held by itself, until");
	expect(text.replaceAll(/\s+/g, " ")).toContain("2 reports about this person");
	const page = await read(`/report/${first}`);
	for (const all of [text, page]) {
		expect(all).not.toMatch(/Alex/);
		expect(all).not.toContain(alex.id);
	}
	expect(page).toContain("Unkind or bullying");
	expect(page).toContain("Delete comment");
	expect(page).not.toContain("Take out of lists");
	expect(page).not.toContain(sam.id);
});

it("shows a reported photo only after a tap, and only on its own page", async () => {
	const { alex, visit } = await shared();
	const id = await report(alex, visit);
	const page = await read(`/report/${id}`);
	expect(page).not.toContain("<img");
	expect(page).toContain(`href="/report/${id}/photos/0"`);
	expect(await read(`/report/${id}/photos/0`)).toContain(`<img src="/report/${id}/photos/0/file"`);
	const file = `/report/${id}/photos/0/file`;
	const photo = await ask(file, { headers: { "Sec-Fetch-Site": "same-origin" } });
	expect(photo.headers.get("Content-Type")).toBe("image/jpeg");
	expect(photo.headers.get("Cache-Control")).toContain("no-store");
	expect(await photo.text()).toBe("the visit");
	for (const from of ["", "cross-site", "none"]) {
		expect((await ask(file, { headers: { "Sec-Fetch-Site": from } })).status).toBe(404);
	}
	for (const nth of ["1", "-1", "..%2f..", "x"]) {
		expect((await ask(`/report/${id}/photos/${nth}`)).status).toBe(404);
	}
});

it("never offers a photo when a child may be in danger, and gives the steps in order", async () => {
	const { alex, sam, visit } = await shared();
	const other = await report(alex, visit);
	const id = await report(alex, { ...visit, reason: "child_in_danger" });
	const cannotSee = async (which: string) => {
		const text = await read(`/report/${which}`);
		expect(text).not.toMatch(/<img|View photo/);
		expect((await ask(`/report/${which}/photos/0`)).status).toBe(404);
		expect((await ask(`/report/${which}/photos/0/file`, { headers: ours })).status).toBe(404);
		return text;
	};
	const text = await cannotSee(id);
	// The same photo, by way of a report with another reason.
	await cannotSee(other);
	const order = ["call 999 first", "/do/ban", "/do/hold", "National Crime Agency", "reference"].map(
		(words) => text.indexOf(words),
	);
	expect(order).toEqual(order.toSorted((one, two) => one - two));
	expect(order[0]).toBeGreaterThan(0);
	expect(text.indexOf("/do/hold")).toBeLessThan(text.indexOf("/do/close"));
	expect(await read(`/report/${id}/do/close`)).toContain("use hold first");

	expect((await press(`/report/${id}/do/ban`)).to).toBe(`/report/${id}`);
	await press(`/report/${id}/do/hold`);
	expect(await (await env.PHOTOS.get(`held/${id}/reported-p.jpg`))?.text()).toBe("the visit");
	expect((await press(`/report/${id}/do/sent`, { more: "two words" })).status).toBe(409);
	expect((await press(`/report/${id}/do/sent`, { more: "AB-1" })).status).toBe(303);
	expect((await press(`/report/${id}/do/close`)).status).toBe(303);
	const done = await cannotSee(id);
	// It is closed by now, and what is held still says no.
	await cannotSee(other);
	expect(done).toContain("Done: they are banned.");
	expect(done).toContain("AB-1");
	expect((await ask(`/report/${id}/do/release`)).status).toBe(409);
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await cannotSee(id)).toContain("A report whose account is gone");
	expect(await read(`/report/${id}/held`)).toContain("reported-p.jpg");
});

it("does each thing by the same rule as its command, and writes down only what, when and where", async () => {
	const { alex, sam, us, visit, comment } = await shared();
	const said = await report(alex, comment);
	const { question } = await press(`/report/${said}/do/delete-comment`);
	expect(question).toContain("Deletes this comment of Sam");
	expect(await count(`list_comments WHERE author_id = '${sam.id}'`)).toBe(0);
	const named = await report(alex, { personId: sam.id, listId: us });
	await press(`/report/${named}/do/make-private`);
	const seen = await report(alex, { ...visit, reason: "spam" });
	await press(`/report/${seen}/do/suspend`);
	expect(await read("/")).toContain("Suspended or banned");
	await press(`/report/${seen}/do/lift`);
	await press(`/report/${seen}/do/close`);
	expect(await count("reports WHERE handled_at IS NULL")).toBe(0);
	const { results } = await env.DB.prepare("SELECT * FROM safety_log ORDER BY id").all();
	expect(results.map(({ action, about, via }) => [action, about, via])).toEqual([
		["delete-comment", said, "page"],
		["make-private", named, "page"],
		["suspend", seen, "page"],
		["lift", seen, "page"],
		["close", seen, "page"],
	]);
	expect(JSON.stringify(results)).not.toMatch(new RegExp(`Sam|script|${sam.id}`));
	expect(await read(`/report/${seen}`)).toContain("Suspension or ban lifted");
	// It goes with the account, because that promises that nothing stays.
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await count("safety_log")).toBe(0);
});

it("removes a profile photo, and its file only once what is held is copied", async () => {
	const { alex, sam, face } = await shared();
	const id = await report(alex, { personId: sam.id });
	await press(`/report/${id}/do/hold`);
	await env.PHOTOS.delete(`held/${id}/profile.jpg`);
	await env.DB.prepare("UPDATE held_files SET state = 'waiting'").run();
	const broken = {
		...ready,
		PHOTOS: {
			get: async () => {
				throw new Error("no");
			},
			delete: async () => {
				throw new Error("never");
			},
		},
	};
	vi.spyOn(console, "error").mockReturnValue();
	const path = `/report/${id}/do/remove-photo`;
	const form = { seal: sealIn(await read(path)) };
	expect((await ask(path, { form, headers: ours, on: broken })).status).toBe(303);
	const seen = await (await sam.call("GET", "/me")).json<{ photo: string | null }>();
	expect(seen.photo).toBeNull();
	expect(await env.PHOTOS.head(face)).not.toBeNull();
	expect(await count("removed_photos")).toBe(1);
	// The check that runs three times a day.
	await app.scheduled(
		{ cron: "", scheduledTime: Date.now(), noRetry: () => {} },
		ready,
		createExecutionContext(),
	);
	expect(await env.PHOTOS.head(face)).toBeNull();
	expect(await (await env.PHOTOS.get(`held/${id}/profile.jpg`))?.text()).toBe("the face");
	expect(await count("removed_photos")).toBe(0);
	expect(await read(`/report/${id}`)).not.toContain("Remove profile photo");

	const { alex: kim, sam: lee, face: other } = await shared();
	const second = await report(kim, { personId: lee.id });
	await press(`/report/${second}/do/remove-photo`);
	expect(await env.PHOTOS.head(other)).toBeNull();
	expect(await count("reports WHERE handled_at IS NULL")).toBe(0);
});

it("says how many photos a check hid from others, and never offers one", async () => {
	const { alex, sam, visit } = await shared();
	await env.DB.prepare("INSERT INTO photo_checking (only) VALUES (1) ON CONFLICT DO NOTHING").run();
	await env.PHOTOS.put(`people/${sam.id}/visits/v/secret.jpg`, "secret");
	await env.DB.batch([
		env.DB.prepare(
			`UPDATE diary SET body = json_set(body, '$.photos', json('["p.jpg","secret.jpg"]'))
			WHERE person_id = ?`,
		).bind(sam.id),
		env.DB.prepare("DELETE FROM photo_checks WHERE person_id = ?").bind(sam.id),
		...["p.jpg", "secret.jpg"].map((name) =>
			env.DB.prepare(
				"INSERT INTO photo_checks (person_id, visit_id, photo, state) VALUES (?, 'v', ?, ?)",
			).bind(sam.id, name, name === "p.jpg" ? "clear" : "flagged"),
		),
	]);
	const id = await report(alex, visit);
	const page = (await read(`/report/${id}`)).replaceAll(/\s+/g, " ");
	expect(page).toContain("1 more photo of it, which others didn’t see");
	expect(page).toContain("/photos/0");
	expect(page).not.toMatch(/\/photos\/1|secret/);
	expect((await ask(`/report/${id}/photos/1/file`, { headers: ours })).status).toBe(404);
	await press(`/report/${id}/do/hold`);
	expect(await (await env.PHOTOS.get(`held/${id}/reported-secret.jpg`))?.text()).toBe("secret");
	await env.DB.prepare("DELETE FROM photo_checking").run();
});

it("looks again at a hidden photo, after a tap, and only one that someone asked about", async () => {
	const { alex, sam, visit } = await shared();
	const version = (await env.PHOTOS.head(`people/${sam.id}/visits/v/p.jpg`))?.version ?? "";
	await env.DB.prepare(
		`INSERT INTO photo_checks (id, person_id, visit_id, photo, state, said, version)
		VALUES ('check', ?1, 'v', 'p.jpg', 'flagged', 'adult LIKELY', ?2)
		ON CONFLICT (person_id, visit_id, photo) DO UPDATE SET id = 'check', state = 'flagged',
			said = 'adult LIKELY', version = ?2`,
	)
		.bind(sam.id, version)
		.run();
	for (const path of ["/photo/check", "/photo/check/view", "/photo/check/do/show-photo"]) {
		expect((await ask(path)).status).toBe(404);
	}
	expect(await sam.status("PUT", "/photo-checks/check/asked")).toBe(204);
	// About someone else, so it changes nothing here.
	await report(sam, { personId: alex.id, reason: "child_in_danger" });
	expect(await read("/")).toContain('href="/photo/check"');
	const page = await read("/photo/check");
	expect(page).toContain("adult LIKELY");
	expect(page).not.toContain("<img");
	expect(await read("/photo/check/view")).toContain('<img src="/photo/check/file"');
	expect(await (await ask("/photo/check/file", { headers: ours })).text()).toBe("the visit");

	const urgent = await report(alex, { ...visit, reason: "child_in_danger" });
	const warned = (await read("/photo/check")).replaceAll(/\s+/g, " ");
	expect(warned).not.toMatch(/View photo|show-photo/);
	expect(warned).toContain(`href="/report/${urgent}"`);
	expect(warned).toContain("Look at that report first");
	expect((await ask("/photo/check/view")).status).toBe(404);
	expect((await ask("/photo/check/file", { headers: ours })).status).toBe(404);
	expect((await ask("/photo/check/do/show-photo")).status).toBe(404);
	await press(`/report/${urgent}/do/release`);
	await press(`/report/${urgent}/do/close`);

	expect((await press("/photo/check/do/show-photo")).to).toBe("/");
	expect(
		await env.DB.prepare("SELECT state FROM photo_checks WHERE id = 'check'").first("state"),
	).toBe("clear");
	expect((await ask("/photo/check")).status).toBe(404);
});

it("puts a link in our emails only once the page is set up", async () => {
	const { alex, sam, visit } = await shared();
	await report(alex, visit);
	expect(JSON.stringify(mail.mock.calls)).not.toContain("https://");
	mail.mockClear();
	const id = crypto.randomUUID();
	const send = (on: object, which: string, reason: string) =>
		app.request(
			`/reports/${which}`,
			{
				method: "PUT",
				headers: { Authorization: `Bearer ${alex.key}` },
				body: JSON.stringify({ personId: sam.id, reason }),
			},
			on,
			createExecutionContext(),
		);
	expect((await send(ready, id, "child_in_danger")).status).toBe(204);
	expect(JSON.stringify(mail.mock.calls)).toContain(`${host}/report/${id}`);
	mail.mockClear();
	const { alex: kim } = await shared();
	expect(
		(
			await app.request(
				`/reports/${crypto.randomUUID()}`,
				{
					method: "PUT",
					headers: { Authorization: `Bearer ${kim.key}` },
					body: JSON.stringify({ personId: sam.id, reason: "spam" }),
				},
				{ ...ready, ACCESS_APP: undefined },
				createExecutionContext(),
			)
		).status,
	).toBe(204);
	expect(mail).toHaveBeenCalledOnce();
	expect(JSON.stringify(mail.mock.calls)).not.toContain("https://");
});

it("forgets what we did after a year", async () => {
	await env.DB.prepare(
		`INSERT INTO safety_log (action, about, via, done_at) VALUES
		('close', 'old', 'page', unixepoch('now', '-366 days')), ('close', 'new', 'page', unixepoch())`,
	).run();
	await app.scheduled(
		{ cron: "", scheduledTime: Date.now(), noRetry: () => {} },
		testEnv,
		createExecutionContext(),
	);
	const { results } = await env.DB.prepare("SELECT about FROM safety_log").all();
	expect(results).toEqual([{ about: "new" }]);
});
