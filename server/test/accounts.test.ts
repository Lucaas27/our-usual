import {
	createExecutionContext,
	createScheduledController,
	waitOnExecutionContext,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { decodeJwt, decodeProtectedHeader, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { hashOf } from "../src/keys.ts";
import { rulesVersion } from "../src/rules-page.ts";

const ours = await generateKeyPair("RS256");
const forged = await generateKeyPair("RS256");
const publicKeys = { keys: [{ ...(await exportJWK(ours.publicKey)), kid: "test", alg: "RS256" }] };
const issuers = { apple: "https://appleid.apple.com", google: "https://accounts.google.com" };
type Provider = keyof typeof issuers;

beforeEach(() => {
	vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(publicKeys));
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

// Each call comes from its own address, so the limit on tries only acts where a test asks for it.
let calls = 0;
const call = (
	method: string,
	path: string,
	key?: string,
	body?: unknown,
	headers: Record<string, string> = {},
	server: Cloudflare.Env = env,
) =>
	app.request(
		path,
		{
			method,
			headers: {
				...headers,
				"CF-Connecting-IP": `test-${(calls += 1)}`,
				...(key && { Authorization: `Bearer ${key}` }),
			},
			body: ArrayBuffer.isView(body) ? body : body === undefined ? undefined : JSON.stringify(body),
		},
		server,
		createExecutionContext(),
	);

async function newCode() {
	const { code } = await (await call("POST", "/sign-in/code")).json<{ code: string }>();
	return code;
}

type Changes = { nonce?: string; audience?: string; issuer?: string; expires?: string };
async function tokenFor(provider: Provider, subject: string, changes: Changes = {}, key = ours) {
	const audience = provider === "apple" ? env.APPLE_CLIENT_ID : env.GOOGLE_CLIENT_ID;
	return new SignJWT({ nonce: changes.nonce ?? (await newCode()) })
		.setProtectedHeader({ alg: "RS256", kid: "test" })
		.setSubject(subject)
		.setIssuer(changes.issuer ?? issuers[provider])
		.setAudience(changes.audience ?? audience)
		.setIssuedAt()
		.setExpirationTime(changes.expires ?? "5m")
		.sign(key.privateKey);
}

type Profile = { id: string; name: string | null; photo: string | null; signIns: Array<string> };
async function signIn(provider: Provider, subject: string) {
	const token = await tokenFor(provider, subject);
	const response = await call("POST", "/sign-in", undefined, { provider, token });
	expect(response.status).toBe(200);
	return response.json<{ key: string; profile: Profile }>();
}

it("makes an account the first time, and opens the same one after that", async () => {
	const first = await signIn("apple", "sam");
	expect(first.profile).toMatchObject({ name: null, photo: null, signIns: ["apple"] });
	const again = await signIn("apple", "sam");
	expect(again.profile.id).toBe(first.profile.id);
	expect(again.key).not.toBe(first.key);
	expect((await signIn("google", "sam")).profile.id).not.toBe(first.profile.id);
});

it("refuses a token that is forged, old, or meant for another app", async () => {
	const bad = [
		tokenFor("apple", "eve", {}, forged),
		tokenFor("apple", "eve", { audience: "com.example.other" }),
		tokenFor("apple", "eve", { issuer: "https://example.com" }),
		tokenFor("apple", "eve", { expires: "-1m" }),
		tokenFor("google", "eve"),
		Promise.resolve("nonsense"),
	];
	for (const token of await Promise.all(bad)) {
		const response = await call("POST", "/sign-in", undefined, { provider: "apple", token });
		expect(response.status).toBe(401);
	}
	const count = env.DB.prepare("SELECT count(*) AS n FROM sign_ins WHERE subject = 'eve'");
	expect(await count.first("n")).toBe(0);
});

it("takes each token once, and only with a code we gave out", async () => {
	const body = { provider: "apple", token: await tokenFor("apple", "once") };
	expect((await call("POST", "/sign-in", undefined, body)).status).toBe(200);
	expect((await call("POST", "/sign-in", undefined, body)).status).toBe(401);
	const token = await tokenFor("apple", "once", { nonce: "made-up" });
	expect((await call("POST", "/sign-in", undefined, { ...body, token })).status).toBe(401);
});

it("refuses a code that is too old", async () => {
	const token = await tokenFor("apple", "late");
	await env.DB.prepare("UPDATE sign_in_codes SET expires_at = unixepoch() - 1").run();
	const response = await call("POST", "/sign-in", undefined, { provider: "apple", token });
	expect(response.status).toBe(401);
});

it("makes one account when two first sign-ins arrive together", async () => {
	const [one, two] = await Promise.all([signIn("google", "twice"), signIn("google", "twice")]);
	expect(one.profile.id).toBe(two.profile.id);
});

it("keeps everything about a person behind their own key", async () => {
	for (const [method, path] of [
		["GET", "/me"],
		["PATCH", "/me"],
		["GET", "/me/photo"],
		["PUT", "/me/photo"],
		["DELETE", "/me/photo"],
		["POST", "/me/sign-ins"],
		["POST", "/me/delete"],
		["POST", "/sign-out"],
		["POST", "/sign-out/others"],
		["GET", "/me/devices"],
		["DELETE", "/me/devices/abc"],
	] as const) {
		expect((await call(method, path)).status).toBe(401);
		expect((await call(method, path, "a".repeat(43))).status).toBe(401);
	}
	const sam = await signIn("apple", "private-sam");
	const priya = await signIn("apple", "private-priya");
	await call("PATCH", "/me", sam.key, { name: "Sam" });
	const theirs = await call("GET", "/me", priya.key);
	expect(await theirs.json()).toEqual(priya.profile);
	expect(theirs.headers.get("Cache-Control")).toBe("no-store");
});

it("stores no key that would work if the database leaked", async () => {
	const { key } = await signIn("apple", "leak");
	const { results } = await env.DB.prepare("SELECT * FROM sessions").all();
	expect(JSON.stringify(results)).not.toContain(key);
});

it("signs out one phone and leaves the others", async () => {
	const phone = await signIn("apple", "two-phones");
	const other = await signIn("apple", "two-phones");
	expect((await call("POST", "/sign-out", phone.key)).status).toBe(204);
	expect((await call("GET", "/me", phone.key)).status).toBe(401);
	expect((await call("GET", "/me", other.key)).status).toBe(200);
});

const useDevice = (key: string, token: string) =>
	call("PUT", "/me/device", key, { token: token.repeat(64), comments: true });
const devices = async (personId: string) =>
	env.DB.prepare(
		"SELECT count(*) AS n FROM devices JOIN sessions USING (key_hash) WHERE person_id = ?",
	)
		.bind(personId)
		.first("n");

type Device = { id: string; model: string | null; lastUsedAt: number; isThis: boolean };
const devicesOf = async (key: string, model?: string) => {
	const headers: Record<string, string> = model ? { "Device-Model": model } : {};
	const response = await call("GET", "/me/devices", key, undefined, headers);
	return (await response.json<{ devices: Array<Device> }>()).devices;
};
const othersOf = async (key: string) => (await devicesOf(key)).filter(({ isThis }) => !isThis);

it("lists the devices of one person by model, this one first, and signs out only the chosen one", async () => {
	const tablet = await signIn("apple", "devices");
	const mine = await signIn("apple", "devices");
	const old = await signIn("apple", "devices");
	const stranger = await signIn("apple", "devices-of-another");
	await devicesOf(tablet.key, "iPad Air");
	await useDevice(tablet.key, "d");

	const list = await devicesOf(mine.key, "iPhone 17");
	expect(list[0]).toMatchObject({ model: "iPhone 17", isThis: true });
	// The third is an app from before it said so.
	expect(new Set(list.map(({ model }) => model))).toEqual(new Set(["iPhone 17", "iPad Air", null]));
	expect(list).toHaveLength(3);
	expect(Math.abs((list[0]?.lastUsedAt ?? 0) - Date.now() / 1000)).toBeLessThan(60);
	// Older versions leave out the model, and that forgets nothing.
	expect((await devicesOf(mine.key))[0]?.model).toBe("iPhone 17");
	await devicesOf(mine.key, "x".repeat(61));
	expect((await devicesOf(mine.key))[0]?.model).toBe("iPhone 17");

	const out = async (key: string, id = "") =>
		(await call("DELETE", `/me/devices/${id}`, key)).status;
	const ipad = list.find(({ model }) => model === "iPad Air")?.id;
	// Someone else can't, and nobody can lock themselves out this way.
	expect(await out(stranger.key, ipad)).toBe(204);
	expect(await out(mine.key, list[0]?.id)).toBe(204);
	expect(await devicesOf(mine.key)).toHaveLength(3);

	expect(await out(mine.key, ipad)).toBe(204);
	expect(await (await call("GET", "/me", tablet.key)).json()).toEqual({ error: "signed_out" });
	expect(await devices(mine.profile.id)).toBe(0);
	expect((await call("GET", "/me", old.key)).status).toBe(200);
});

it("signs out every other phone, and stops their notifications", async () => {
	const lost = await signIn("apple", "lost-phone");
	const tablet = await signIn("apple", "lost-phone");
	const mine = await signIn("apple", "lost-phone");
	const stranger = await signIn("apple", "not-lost");
	expect((await useDevice(lost.key, "a")).status).toBe(204);
	expect((await useDevice(mine.key, "b")).status).toBe(204);
	const others = () => othersOf(mine.key);
	expect(await others()).toHaveLength(2);

	expect((await call("POST", "/sign-out/others", mine.key)).status).toBe(204);
	for (const { key } of [lost, tablet]) {
		const response = await call("GET", "/me", key);
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ error: "signed_out" });
	}
	expect(await others()).toEqual([]);
	expect(await devices(mine.profile.id)).toBe(1);
	expect(await env.DB.prepare("SELECT count(*) AS n FROM devices").first("n")).toBe(1);
	expect((await call("GET", "/me", stranger.key)).status).toBe(200);
});

it("removes phones that weren't used for a year, with where to notify them", async () => {
	const away = await signIn("apple", "long-gone");
	await useDevice(away.key, "c");
	const mine = await signIn("apple", "long-gone");
	await env.DB.prepare(
		"UPDATE sessions SET last_used_at = unixepoch() - 366 * 86400 WHERE key_hash = ?",
	)
		.bind(await hashOf(away.key))
		.run();
	expect(await othersOf(mine.key)).toEqual([]);
	await signIn("apple", "someone-new");
	expect((await rowsAbout(mine.profile.id))[2]).toBe(1);
	expect(await devices(mine.profile.id)).toBe(0);
	expect((await call("GET", "/me", mine.key)).status).toBe(200);
});

it("forgets a phone that hasn't been used for a year, and remembers one that has", async () => {
	const { key, profile } = await signIn("apple", "away");
	const age = (days: number) =>
		env.DB.prepare("UPDATE sessions SET last_used_at = unixepoch() - ? WHERE person_id = ?")
			.bind(days * 86_400, profile.id)
			.run();
	await age(300);
	expect((await call("GET", "/me", key)).status).toBe(200);
	await age(0);
	await age(366);
	expect((await call("GET", "/me", key)).status).toBe(401);
});

it("counts a visit to the app as using the phone", async () => {
	const { key, profile } = await signIn("apple", "active");
	const session = env.DB.prepare(
		"SELECT unixepoch() - last_used_at AS age FROM sessions WHERE person_id = ?",
	).bind(profile.id);
	await env.DB.prepare(
		"UPDATE sessions SET last_used_at = unixepoch() - 200000 WHERE person_id = ?",
	)
		.bind(profile.id)
		.run();
	await call("GET", "/me", key);
	expect(await session.first("age")).toBeLessThan(10);
});

it("still answers when the database can't note that the phone was used", async () => {
	const { key, profile } = await signIn("apple", "read-only");
	await env.DB.prepare(
		"UPDATE sessions SET last_used_at = unixepoch() - 2 * 86400 WHERE person_id = ?",
	)
		.bind(profile.id)
		.run();
	await env.DB.prepare(
		"CREATE TRIGGER no_writes BEFORE UPDATE ON sessions BEGIN SELECT RAISE(ABORT, 'no writes'); END",
	).run();
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	try {
		const response = await call("GET", "/me", key);
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({ id: profile.id });
		expect(log).toHaveBeenCalledOnce();
	} finally {
		await env.DB.prepare("DROP TRIGGER no_writes").run();
	}
});

it("saves a tidy name and refuses an empty or very long one", async () => {
	const { key } = await signIn("apple", "name");
	const saved = await call("PATCH", "/me", key, { name: "  Sam \n Test " });
	expect(await saved.json()).toMatchObject({ name: "Sam Test" });
	for (const name of ["", "   ", "x".repeat(51), 7, undefined]) {
		expect((await call("PATCH", "/me", key, { name })).status).toBe(400);
	}
});

it("connects both Apple and Google to one account", async () => {
	const { key, profile } = await signIn("apple", "both");
	const token = await tokenFor("google", "both-google");
	const connected = await call("POST", "/me/sign-ins", key, { provider: "google", token });
	expect(await connected.json()).toMatchObject({ signIns: ["apple", "google"] });
	expect((await signIn("google", "both-google")).profile.id).toBe(profile.id);
});

it("never takes a sign-in away from another account", async () => {
	const other = await signIn("google", "taken");
	const { key, profile } = await signIn("apple", "taker");
	const taken = { provider: "google", token: await tokenFor("google", "taken") };
	const response = await call("POST", "/me/sign-ins", key, taken);
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({ error: "has_another_account" });
	expect((await signIn("google", "taken")).profile.id).toBe(other.profile.id);

	const second = { provider: "apple", token: await tokenFor("apple", "second-apple") };
	const refused = await call("POST", "/me/sign-ins", key, second);
	expect(await refused.json()).toEqual({ error: "already_has_one" });
	expect((await signIn("apple", "taker")).profile.id).toBe(profile.id);
});

const jpeg = (last: number) => new Uint8Array([0xff, 0xd8, 0xff, last, 0xff, 0xd9]);
it("keeps one photo of a person, and removes the old file", async () => {
	const { key, profile } = await signIn("apple", "photo");
	const files = async () => (await env.PHOTOS.list({ prefix: `people/${profile.id}/` })).objects;

	expect((await call("GET", "/me/photo", key)).status).toBe(404);
	const first = await (await call("PUT", "/me/photo", key, jpeg(1))).json<Profile>();
	const second = await (await call("PUT", "/me/photo", key, jpeg(2))).json<Profile>();
	expect(first.photo).not.toBe(second.photo);
	expect(await files()).toHaveLength(1);
	const photo = await call("GET", "/me/photo", key);
	expect(new Uint8Array(await photo.arrayBuffer())).toEqual(jpeg(2));

	expect(await (await call("DELETE", "/me/photo", key)).json()).toMatchObject({ photo: null });
	expect(await files()).toHaveLength(0);
});

it("leaves no file behind when two photos arrive at the same moment", async () => {
	const { key, profile } = await signIn("apple", "two-photos");
	const put = env.PHOTOS.put.bind(env.PHOTOS);
	const { promise: both, resolve: goOn } = Promise.withResolvers<void>();
	let kept = 0;
	// Neither goes on until both files are there.
	vi.spyOn(env.PHOTOS, "put").mockImplementation(async (...file: Parameters<typeof put>) => {
		const saved = await put(...file);
		kept += 1;
		if (kept === 2) {
			goOn();
		}
		await both;
		return saved;
	});
	const answers = await Promise.all([1, 2].map((n) => call("PUT", "/me/photo", key, jpeg(n))));
	expect(answers.map(({ status }) => status)).toEqual([200, 200]);
	const { objects } = await env.PHOTOS.list({ prefix: `people/${profile.id}/` });
	expect(objects).toHaveLength(1);
	expect((await call("GET", "/me/photo", key)).status).toBe(200);
});

it("slows down someone who changes their photo too often", async () => {
	const { key } = await signIn("apple", "many-photos");
	const limit = vi.spyOn(env.CHANGE_LIMIT, "limit").mockResolvedValue({ success: false });
	expect((await call("PUT", "/me/photo", key, jpeg(1))).status).toBe(429);
	limit.mockRestore();
	expect((await call("PUT", "/me/photo", key, jpeg(1))).status).toBe(200);
});

it("takes a photo only when it is all there", async () => {
	const { key } = await signIn("apple", "half-photo");
	const status = async (...bytes: Array<number>) =>
		(await call("PUT", "/me/photo", key, new Uint8Array(bytes))).status;
	expect(await status(0xff, 0xd8, 0xff, 1, 2)).toBe(400);
	expect(await status(0xff, 0xd8, 0xff)).toBe(400);
	expect(await status(0xff, 0xd8, 0xff, 0xd9)).toBe(400);
	expect(await status(1, 0xd8, 0xff, 1, 0xff, 0xd9)).toBe(400);
	expect(await status(0xff, 0xd8, 0xff, 1, 0xff, 0xd9, 0, 0)).toBe(200);
});

it("refuses a photo that is too large or isn't a photo", async () => {
	const { key } = await signIn("apple", "bad-photo");
	const page = new TextEncoder().encode("<html></html>");
	expect((await call("PUT", "/me/photo", key, page)).status).toBe(400);
	const large = new Uint8Array(1024 * 1024 + 1).fill(0xff);
	expect((await call("PUT", "/me/photo", key, large)).status).toBe(413);
});

it("says it is our fault, not the token's, when Apple can't be reached", async () => {
	vi.resetModules();
	const { readToken } = await import("../src/identity.ts");
	const token = await tokenFor("apple", "offline");
	vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
	await expect(readToken(env, "apple", token)).rejects.toThrow("offline");
});

it("slows down someone who keeps trying", async () => {
	vi.spyOn(env.SIGN_IN_LIMIT, "limit").mockResolvedValue({ success: false });
	vi.spyOn(env.SIGN_IN_CODE_LIMIT, "limit").mockResolvedValue({ success: false });
	expect((await call("POST", "/sign-in/code")).status).toBe(429);
	expect((await call("POST", "/sign-in", undefined, {})).status).toBe(429);
});

/** Answers as Apple does, and keeps what it was asked. */
function apple(subject: string, refuse?: string) {
	const asked: Array<[path: string, fields: Record<string, string>]> = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const { pathname } = new URL(String(input));
		if (pathname === "/auth/keys") {
			return Response.json(publicKeys);
		}
		const form = await new Request("https://example.com", init).text();
		asked.push([pathname, Object.fromEntries(new URLSearchParams(form))]);
		if (pathname === refuse) {
			return Response.json({ error: "invalid_grant" }, { status: 400 });
		}
		return pathname === "/auth/token"
			? Response.json({ refresh_token: "refresh", id_token: await tokenFor("apple", subject) })
			: new Response();
	});
	return asked;
}

const rowsAbout = async (personId: string) => {
	const tables = ["people WHERE id", "sign_ins WHERE person_id", "sessions WHERE person_id"];
	const counts = await env.DB.batch<{ count: number }>(
		[...tables, "diary WHERE person_id"].map((table) =>
			env.DB.prepare(`SELECT count(*) AS count FROM ${table} = ?`).bind(personId),
		),
	);
	return counts.map(({ results }) => results[0]?.count);
};
const filesOf = async (personId: string) =>
	(await env.PHOTOS.list({ prefix: `people/${personId}/` })).objects.length;

async function withDiary(subject: string) {
	const account = await signIn("apple", subject);
	const visit = { id: "v", kind: "visit", changedAt: 1, body: { photos: ["one.jpg"] } };
	await call("POST", "/diary/changes", account.key, { changes: [visit] });
	await call("PUT", "/diary/visits/v/photos/one.jpg", account.key, jpeg(1));
	await call("PUT", "/me/photo", account.key, jpeg(2));
	expect(await rowsAbout(account.profile.id)).toEqual([1, 1, 1, 1]);
	expect(await filesOf(account.profile.id)).toBe(2);
	return account;
}

it("deletes everything about a person, takes the app off their Apple account, and touches nobody else", async () => {
	const other = await withDiary("stays");
	const { key, profile } = await withDiary("leaves");
	const asked = apple("leaves");
	expect((await call("POST", "/me/delete", key, { appleCode: "fresh" })).status).toBe(204);
	expect(asked).toMatchObject([
		["/auth/token", { grant_type: "authorization_code", code: "fresh" }],
		["/auth/revoke", { token: "refresh", client_id: "com.tastediary.app" }],
	]);
	const secret = asked[0]?.[1].client_secret ?? "";
	expect(decodeProtectedHeader(secret)).toEqual({ alg: "ES256", kid: env.APPLE_KEY_ID });
	expect(decodeJwt(secret)).toMatchObject({ iss: env.APPLE_TEAM_ID, sub: env.APPLE_CLIENT_ID });

	expect(await rowsAbout(profile.id)).toEqual([0, 0, 0, 0]);
	expect(await filesOf(profile.id)).toBe(0);
	expect((await call("GET", "/me", key)).status).toBe(401);
	expect(await rowsAbout(other.profile.id)).toEqual([1, 1, 1, 1]);
	expect(await filesOf(other.profile.id)).toBe(2);
	expect((await signIn("apple", "leaves")).profile.id).not.toBe(profile.id);
});

it("keeps nothing about someone new who refuses the rules, not even with Apple", async () => {
	const { key, profile } = await signIn("apple", "young");
	await signIn("apple", "young");
	await call("PUT", "/me/photo", key, jpeg(1));
	const asked = apple("young");
	expect((await call("POST", "/me/refuse-rules", key, { appleCode: "fresh" })).status).toBe(204);
	expect(await rowsAbout(profile.id)).toEqual([0, 0, 0, 0]);
	expect(await filesOf(profile.id)).toBe(0);
	expect(asked.map(([path]) => path)).toEqual(["/auth/token", "/auth/revoke"]);
	const after = await call("GET", "/me", key);
	expect([after.status, await after.json()]).toEqual([401, { error: "signed_out" }]);

	// Google has nothing to undo, and a code that Apple refuses changes nothing.
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const google = await signIn("google", "young");
	expect((await call("POST", "/me/refuse-rules", google.key)).status).toBe(204);
	expect(await rowsAbout(google.profile.id)).toEqual([0, 0, 0, 0]);
	const late = await signIn("apple", "late-no");
	apple("late-no", "/auth/token");
	expect((await call("POST", "/me/refuse-rules", late.key, { appleCode: "old" })).status).toBe(204);
	expect(await rowsAbout(late.profile.id)).toEqual([0, 0, 0, 0]);
});

it("never deletes an account in use for refusing the rules", async () => {
	const named = await signIn("apple", "in-use-name");
	await call("PATCH", "/me", named.key, { name: "Sam" });
	const logged = await withDiary("in-use-diary");
	const listed = await signIn("apple", "in-use-list");
	await call("PUT", `/lists/${crypto.randomUUID()}`, listed.key, { name: "Us", audience: "me" });
	for (const { key, profile } of [named, logged, listed]) {
		const before = await rowsAbout(profile.id);
		const asked = apple("anyone");
		const answer = await call("POST", "/me/refuse-rules", key, { appleCode: "fresh" });
		expect([answer.status, await answer.json()]).toEqual([409, { error: "account_in_use" }]);
		expect(asked).toEqual([]);
		expect(await rowsAbout(profile.id)).toEqual(before);
		expect((await call("GET", "/me", key)).status).toBe(200);
	}
	expect(await filesOf(logged.profile.id)).toBe(2);
	expect((await call("POST", "/me/refuse-rules")).status).toBe(401);
});

it("deletes the account even when Apple refuses, or nobody asked Apple", async () => {
	const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const refused = await withDiary("refused");
	apple("refused", "/auth/token");
	expect((await call("POST", "/me/delete", refused.key, { appleCode: "old" })).status).toBe(204);
	expect(await rowsAbout(refused.profile.id)).toEqual([0, 0, 0, 0]);
	expect(String(logged.mock.lastCall?.[0])).toContain("invalid_grant");

	const silent = await withDiary("silent");
	const asked = apple("silent");
	expect((await call("POST", "/me/delete", silent.key)).status).toBe(204);
	expect(asked).toEqual([]);
	expect(await filesOf(silent.profile.id)).toBe(0);
});

it("leaves someone else's Apple account connected", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const { key } = await withDiary("mine");
	const asked = apple("someone-else");
	expect((await call("POST", "/me/delete", key, { appleCode: "fresh" })).status).toBe(204);
	expect(asked.map(([path]) => path)).toEqual(["/auth/token"]);
});

it("keeps the account when its photos couldn't be deleted, so that it can be tried again", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const { key, profile } = await withDiary("again");
	vi.spyOn(env.PHOTOS, "delete").mockRejectedValueOnce(new Error("storage is down"));
	expect((await call("POST", "/me/delete", key)).status).toBe(500);
	expect(await rowsAbout(profile.id)).toEqual([1, 1, 1, 1]);
	expect((await call("POST", "/me/delete", key)).status).toBe(204);
	expect(await rowsAbout(profile.id)).toEqual([0, 0, 0, 0]);
});

/** Signs in, bans whoever it is, and deletes the account, on a server with or without the key. */
async function banAndDelete(provider: Provider, subject: string, server: Cloudflare.Env) {
	const { key, profile } = await signIn(provider, subject);
	await env.DB.prepare("INSERT INTO suspensions (person_id, for_good) VALUES (?, 1)")
		.bind(profile.id)
		.run();
	expect((await call("POST", "/me/delete", key, {}, {}, server)).status).toBe(204);
}
const tryAgain = async (provider: Provider, subject: string, server: Cloudflare.Env) =>
	call(
		"POST",
		"/sign-in",
		undefined,
		{ provider, token: await tokenFor(provider, subject) },
		{},
		server,
	);
const kept = () => env.DB.prepare("SELECT count(*) AS n FROM banned_sign_ins").first<number>("n");

it("lets nobody we banned make a new account after deleting the old one", async () => {
	const server = { ...env, BAN_KEY: "made up for this test" };
	await banAndDelete("google", "banned", server);
	const refused = await tryAgain("google", "banned", server);
	expect([refused.status, await refused.json()]).toEqual([403, { error: "banned" }]);
	// Nor can they add it to another account.
	const other = await signIn("apple", "other");
	const token = await tokenFor("google", "banned");
	const body = { provider: "google", token };
	expect((await call("POST", "/me/sign-ins", other.key, body, {}, server)).status).toBe(403);
	// The same code from Apple is someone else.
	expect((await tryAgain("apple", "banned", server)).status).toBe(200);

	const { results } = await env.DB.prepare("SELECT hash FROM banned_sign_ins").all();
	expect(results).toEqual([{ hash: expect.stringMatching(/^[\da-f]{64}$/) }]);
	await env.DB.prepare("DELETE FROM banned_sign_ins").run();
	expect((await tryAgain("google", "banned", server)).status).toBe(200);
});

it("keeps nothing of anyone else who deletes their account", async () => {
	const server = { ...env, BAN_KEY: "made up for this test" };
	for (const isSuspended of [false, true]) {
		const { key, profile } = await signIn("google", "leaves");
		if (isSuspended) {
			await env.DB.prepare("INSERT INTO suspensions (person_id) VALUES (?)").bind(profile.id).run();
		}
		expect((await call("POST", "/me/delete", key, {}, {}, server)).status).toBe(204);
		expect(await kept()).toBe(0);
		expect((await tryAgain("google", "leaves", server)).status).toBe(200);
	}
});

it("still deletes the account of someone banned while the key isn't set", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	await banAndDelete("google", "early", env);
	expect(log).toHaveBeenCalledWith("Someone banned can come back, because BAN_KEY isn’t set");
	expect(await kept()).toBe(0);
	expect((await tryAgain("google", "early", env)).status).toBe(200);
});

/** What a version of the app that can ask someone to sign in again says about itself. */
const canProve = { "Can-Prove": "yes" };

it("asks a phone that can for a new sign-in before it deletes the account", async () => {
	const { key, profile } = await withDiary("proves");
	const remove = (body?: object, headers = canProve) =>
		call("POST", "/me/delete", key, body, headers);
	const used = await tokenFor("apple", "proves");
	await call("POST", "/sign-in", undefined, { provider: "apple", token: used });
	for (const body of [
		undefined,
		{ appleCode: "fresh" },
		{ provider: "apple", token: "nonsense" },
		{ provider: "apple", token: used },
	]) {
		const response = await remove(body);
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ error: "not_verified" });
	}
	const other = await remove({ provider: "apple", token: await tokenFor("apple", "stranger") });
	expect(other.status).toBe(403);
	expect(await other.json()).toEqual({ error: "not_yours" });
	expect((await rowsAbout(profile.id))[0]).toBe(1);
	expect(await filesOf(profile.id)).toBe(2);

	const mine = { provider: "apple", token: await tokenFor("apple", "proves") };
	expect((await remove(mine)).status).toBe(204);
	expect(await rowsAbout(profile.id)).toEqual([0, 0, 0, 0]);
});

it("keeps asking once a phone has said that it can", async () => {
	const token = await tokenFor("apple", "said-so");
	const signedIn = await call(
		"POST",
		"/sign-in",
		undefined,
		{ provider: "apple", token },
		canProve,
	);
	const { key: fromStart } = await signedIn.json<{ key: string }>();
	// Signed in with an older version, and updated since.
	const { key: updated } = await signIn("apple", "said-so");
	await call("GET", "/me", updated, undefined, canProve);
	for (const key of [fromStart, updated]) {
		expect((await call("POST", "/me/delete", key)).status).toBe(401);
		const google = { provider: "google", token: await tokenFor("google", "said-so-google") };
		const added = await call("POST", "/me/sign-ins", key, google);
		expect(added.status).toBe(403);
		expect(await (await call("GET", "/me", key)).json()).toMatchObject({ signIns: ["apple"] });
	}
});

it("tells every phone that the account was deleted, in a way that older versions understand", async () => {
	const mine = await withDiary("two-to-tell");
	const other = await signIn("apple", "two-to-tell");
	const left = await signIn("apple", "two-to-tell");
	await call("POST", "/sign-out", left.key);
	expect((await call("POST", "/me/delete", mine.key)).status).toBe(204);

	const deleted = { error: "signed_out", why: "account_deleted" };
	// The one that asked too, in case it never got the answer.
	for (const { key } of [mine, other]) {
		for (const [method, path] of [
			["GET", "/me"],
			["GET", "/diary/changes?since=0"],
			["POST", "/me/delete"],
		] as const) {
			const response = await call(method, path, key);
			expect(response.status).toBe(401);
			expect(await response.json()).toEqual(deleted);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
		}
	}
	expect(await (await call("GET", "/me", left.key)).json()).toEqual({ error: "signed_out" });
	expect(await (await call("GET", "/me", "a".repeat(43))).json()).toEqual({ error: "signed_out" });

	// Signing in again makes another account, which has nothing to do with this.
	const again = await signIn("apple", "two-to-tell");
	expect((await call("GET", "/me", again.key)).status).toBe(200);
});

it("remembers nothing about the person, and forgets the phones after a year", async () => {
	const { key, profile } = await withDiary("forgotten");
	await call("POST", "/me/delete", key);
	const kept = env.DB.prepare("SELECT * FROM deleted_sessions WHERE key_hash = ?").bind(
		await hashOf(key),
	);
	const row = await kept.first();
	expect(Object.keys(row ?? {})).toEqual(["key_hash", "expires_at"]);
	expect(JSON.stringify(row)).not.toContain(profile.id);
	await env.DB.prepare("UPDATE deleted_sessions SET expires_at = unixepoch() - 1").run();
	expect(await (await call("GET", "/me", key)).json()).toEqual({ error: "signed_out" });
	await signIn("apple", "tidies-up");
	expect(await kept.first()).toBeNull();
});

it("never says that an account was deleted when it wasn't", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const { key, profile } = await withDiary("still-here");
	await env.DB.prepare(
		"CREATE TRIGGER no_deletes BEFORE DELETE ON people BEGIN SELECT RAISE(ABORT, 'no'); END",
	).run();
	try {
		expect((await call("POST", "/me/delete", key)).status).toBe(500);
	} finally {
		await env.DB.prepare("DROP TRIGGER no_deletes").run();
	}
	expect((await call("GET", "/me", key)).status).toBe(200);
	const kept = env.DB.prepare("SELECT 1 FROM deleted_sessions WHERE key_hash = ?");
	expect(await kept.bind(await hashOf(key)).first()).toBeNull();
	expect((await rowsAbout(profile.id))[0]).toBe(1);

	// Removed by us, not by them: their phones keep what they have.
	await env.DB.prepare("DELETE FROM people WHERE id = ?").bind(profile.id).run();
	expect(await (await call("GET", "/me", key)).json()).toEqual({ error: "signed_out" });
});

const deletedPhones = () =>
	env.DB.prepare("SELECT count(*) AS n FROM deleted_sessions").first<number>("n");
const stop = (personId: string, forGood: boolean) =>
	env.DB.prepare("INSERT INTO suspensions (person_id, for_good) VALUES (?, ?)")
		.bind(personId, Number(forGood))
		.run();
/** Signs in with a version of the app that can ask someone to sign in again. */
async function signInNow(provider: Provider, subject: string) {
	const token = await tokenFor(provider, subject);
	const response = await call("POST", "/sign-in", undefined, { provider, token }, canProve);
	return response.json<{ key: string; profile: Profile }>();
}

it.each([false, true])(
	"leaves someone we stopped their phones, the rules, their diary and the way out (for good: %s)",
	async (forGood) => {
		const server = { ...env, BAN_KEY: "made up for this test" };
		const subject = `stopped-${forGood}`;
		const lost = await signInNow("apple", subject);
		const { key, profile } = await signInNow("apple", subject);
		const ask = (method: string, path: string, body?: unknown) =>
			call(method, path, key, body, canProve, server);
		await stop(profile.id, forGood);

		const [other] = await othersOf(key);
		expect((await ask("DELETE", `/me/devices/${other?.id}`)).status).toBe(204);
		expect(await othersOf(key)).toEqual([]);
		expect((await ask("POST", "/sign-out/others")).status).toBe(204);
		// Only signed out, so the diary on that phone stays.
		expect(await (await call("GET", "/me", lost.key)).json()).toEqual({ error: "signed_out" });

		const accepted = await ask("POST", "/me/rules", { version: rulesVersion });
		expect(await accepted.json()).toMatchObject({ rules: null });
		const visit = { id: "v", kind: "visit", changedAt: 1, body: { photos: [] } };
		expect((await ask("POST", "/diary/changes", { changes: [visit] })).status).toBe(204);
		expect((await ask("GET", "/diary/changes?since=0")).status).toBe(200);
		expect((await ask("POST", "/me/refuse-rules")).status).toBe(409);
		expect(await kept()).toBe(0);

		expect((await ask("POST", "/me/delete", {})).status).toBe(401);
		expect(await deletedPhones()).toBe(0);
		const proof = { provider: "apple", token: await tokenFor("apple", subject) };
		expect((await ask("POST", "/me/delete", proof)).status).toBe(204);
		expect(await deletedPhones()).toBe(1);
		await env.DB.batch(
			["deleted_sessions", "banned_sign_ins"].map((table) =>
				env.DB.prepare(`DELETE FROM ${table}`),
			),
		);
	},
);

it("keeps out someone banned, tells their phones and deletes them all at once, or does none of it", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const server = { ...env, BAN_KEY: "made up for this test" };
	const mine = await signIn("google", "all-at-once");
	const other = await signIn("google", "all-at-once");
	const { key, profile } = mine;
	await stop(profile.id, true);
	const now = async () => [await kept(), await deletedPhones(), (await rowsAbout(profile.id))[0]];
	const remove = async () => (await call("POST", "/me/delete", key, {}, {}, server)).status;
	await env.DB.prepare(
		"CREATE TRIGGER no_deletes BEFORE DELETE ON people BEGIN SELECT RAISE(ABORT, 'no'); END",
	).run();
	try {
		expect(await remove()).toBe(500);
		expect(await now()).toEqual([0, 0, 1]);
	} finally {
		await env.DB.prepare("DROP TRIGGER no_deletes").run();
	}
	expect(await remove()).toBe(204);
	expect(await now()).toEqual([1, 2, 0]);
	for (const phone of [mine, other]) {
		expect(await (await call("GET", "/me", phone.key)).json()).toEqual({
			error: "signed_out",
			why: "account_deleted",
		});
	}
	expect((await tryAgain("google", "all-at-once", server)).status).toBe(403);
});

it("lets nobody get round a ban by refusing the rules, and never tells their phones to erase", async () => {
	const server = { ...env, BAN_KEY: "made up for this test" };
	const before = { banned: await kept(), phones: await deletedPhones() };
	for (const [subject, forGood] of [
		["refuses-suspended", false],
		["refuses-banned", true],
	] as const) {
		const { key, profile } = await signInNow("apple", subject);
		await stop(profile.id, forGood);
		// It asks for no proof: there is nothing in the account to lose.
		const refused = await call("POST", "/me/refuse-rules", key, {}, canProve, server);
		expect(refused.status).toBe(204);
		expect((await rowsAbout(profile.id))[0]).toBe(0);
		expect(await (await call("GET", "/me", key)).json()).toEqual({ error: "signed_out" });
		expect((await tryAgain("apple", subject, server)).status).toBe(forGood ? 403 : 200);
	}
	expect(await kept()).toBe((before.banned ?? 0) + 1);
	expect(await deletedPhones()).toBe(before.phones);
});

it("forgets the phones of deleted accounts within a year, without anyone signing in", async () => {
	const { key } = await signIn("google", "year");
	await call("POST", "/me/delete", key);
	const last = env.DB.prepare("SELECT max(expires_at) - unixepoch() AS left FROM deleted_sessions");
	expect(await last.first("left")).toBeLessThan(365 * 86_400);
	await env.DB.prepare("UPDATE deleted_sessions SET expires_at = unixepoch() - 1").run();
	const context = createExecutionContext();
	await app.scheduled(createScheduledController(), env, context);
	await waitOnExecutionContext(context);
	expect(await deletedPhones()).toBe(0);
});
