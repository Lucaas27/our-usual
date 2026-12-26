import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { join, mail, person, testEnv } from "./people.ts";

beforeEach(() => {
	mail.mockReset().mockResolvedValue({ messageId: "m" });
});
afterEach(() => {
	vi.restoreAllMocks();
});

let calls = 0;
const write = (body: unknown, from = `contact-${(calls += 1)}`) =>
	app.request(
		"/contact",
		{ method: "POST", headers: { "CF-Connecting-IP": from }, body: JSON.stringify(body) },
		testEnv,
	);
const good = {
	message: " The map stays grey. ",
	email: "alex@example.com",
	version: "1.22.0",
	system: "27.1",
};

it("emails us what someone wrote, so that replying answers them", async () => {
	expect((await write(good)).status).toBe(204);
	expect(mail).toHaveBeenCalledOnce();
	const sent = mail.mock.calls[0]?.[0];
	expect(sent).toMatchObject({ to: "us@example.com", replyTo: "alex@example.com" });
	expect(sent).toHaveProperty("text", expect.stringMatching(/^The map stays grey\.\n/));
	expect(sent).toHaveProperty("text", expect.stringContaining("TasteDiary 1.22.0, iOS 27.1"));
});

it("needs a message and a whole email address", async () => {
	for (const wrong of [
		{ message: " " },
		{ message: "x".repeat(4001) },
		{ email: undefined },
		{ email: "alex" },
		{ email: "alex@example" },
		{ email: "alex@example.com, sam@example.com" },
		{ email: "alex@example.com\nBcc: sam@example.com" },
	]) {
		expect((await write({ ...good, ...wrong })).status).toBe(400);
	}
	expect(mail).not.toHaveBeenCalled();
});

it("ignores a version that isn't one", async () => {
	await write({ ...good, version: "<b>", system: 3 });
	expect(mail.mock.calls[0]?.[0]).toHaveProperty(
		"text",
		expect.stringContaining("TasteDiary unknown, iOS unknown"),
	);
});

it("lets one address write only a few times a minute", async () => {
	const statuses: Array<number> = [];
	// The count starts again with each minute. Seven in a row go over it even if one begins halfway.
	for (let n = 0; n < 7; n += 1) {
		statuses.push((await write(good, "busy")).status);
	}
	expect(statuses.slice(0, 3)).toEqual([204, 204, 204]);
	expect(statuses).toContain(429);
});

it("still takes a message when someone else sends too many", async () => {
	for (let n = 0; n < 25; n += 1) {
		await write(good, "flood");
	}
	expect((await write(good)).status).toBe(204);
});

it("says when it wasn't sent, and logs nothing about whoever wrote", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	mail.mockRejectedValue(
		Object.assign(new Error("alex@example.com"), { code: "E_DELIVERY_FAILED" }),
	);
	expect((await write(good)).status).toBe(502);
	expect(log.mock.calls).toEqual([["An email wasn’t sent: E_DELIVERY_FAILED"]]);
});

it("tells us about a report once, without what was said, and keeps it if that fails", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	await join(alex, await sam.link(await sam.make()));
	const report = { reason: "spam", personId: sam.id };
	mail.mockRejectedValueOnce(new Error("no"));
	expect(await alex.status("PUT", "/reports/mail-1", report)).toBe(204);
	expect(await alex.status("PUT", "/reports/mail-1", report)).toBe(204);
	expect(mail).toHaveBeenCalledOnce();
	expect(JSON.stringify(mail.mock.calls[0]?.[0])).not.toContain("Sam");
});
