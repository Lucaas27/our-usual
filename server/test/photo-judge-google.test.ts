import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { google } from "../src/photo-judge-google.ts";

afterEach(() => vi.restoreAllMocks());

const photo = new Uint8Array([0xff, 0xd8, 0xff, 1, 0xff, 0xd9]);
const server = { ...env, GOOGLE_VISION_KEY: "made up for this test" };
const answers = (body: object, status = 200) =>
	vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body, { status }));
const says = (adult: string, racy = "VERY_UNLIKELY") =>
	answers({ responses: [{ safeSearchAnnotation: { adult, racy } }] });
const ask = () => google.judge(server, photo);

it.each([
	["VERY_UNLIKELY", false],
	["UNLIKELY", false],
	["POSSIBLE", false],
	["LIKELY", true],
	["VERY_LIKELY", true],
])("takes adult %s for flagged: %s", async (adult, isFlagged) => {
	says(adult);
	expect(await ask()).toEqual({ isFlagged, said: `adult ${adult}` });
});

it("doesn't flag a photo for being racy alone", async () => {
	says("UNLIKELY", "VERY_LIKELY");
	expect(await ask()).toMatchObject({ isFlagged: false });
});

it("asks for that one answer, with the key in a header only", async () => {
	const sent = says("UNLIKELY");
	await ask();
	const [address, request] = sent.mock.lastCall ?? [];
	expect(address).toBe("https://vision.googleapis.com/v1/images:annotate");
	expect(JSON.parse(String(request?.body))).toEqual({
		requests: [{ image: { content: "/9j/Af/Z" }, features: [{ type: "SAFE_SEARCH_DETECTION" }] }],
	});
	expect(String(request?.body)).not.toContain(server.GOOGLE_VISION_KEY);
	expect(new Headers(request?.headers).get("X-Goog-Api-Key")).toBe(server.GOOGLE_VISION_KEY);
	expect(request?.redirect).toBe("manual");
});

it.each([
	{},
	{ responses: [] },
	{ responses: [{}] },
	{ responses: [{ safeSearchAnnotation: { racy: "UNLIKELY" } }] },
	{ responses: [{ safeSearchAnnotation: { adult: "UNKNOWN" } }] },
	{ responses: [{ safeSearchAnnotation: { adult: "constructor" } }] },
])("never takes an answer without a likelihood for a yes: %j", async (body) => {
	answers(body);
	await expect(ask()).rejects.toMatchObject({ code: "unreadable_answer", isPhotosFault: false });
});

it("tells a picture it can't read from a service that is down", async () => {
	answers({ responses: [{ error: { code: 3, message: "Bad image data." } }] });
	await expect(ask()).rejects.toMatchObject({ code: "google_3", isPhotosFault: true });
	answers({ responses: [{ error: { code: 14, message: "Later" } }] });
	await expect(ask()).rejects.toMatchObject({ code: "google_14", isPhotosFault: false });
	for (const status of [302, 400, 403, 429, 500]) {
		answers({ error: { message: "private detail" } }, status);
		await expect(ask()).rejects.toMatchObject({
			message: `No verdict: http_${status}`,
			isPhotosFault: false,
		});
	}
});

it("isn't ready without a key", () => {
	expect(google.isReady(env)).toBe(false);
	expect(google.isReady({ ...env, GOOGLE_VISION_KEY: "" })).toBe(false);
	expect(google.isReady(server)).toBe(true);
});
