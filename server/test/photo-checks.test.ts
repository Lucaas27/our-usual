import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { run } from "../safety/commands.ts";
import app from "../src/index.ts";
import { checkPhotos } from "../src/photo-checks.ts";
import { NoVerdict } from "../src/no-verdict.ts";
import { service } from "../src/photo-judge.ts";
import { rulesVersion } from "../src/rules-page.ts";
import { clears, flags, join, look, mail, person, request, testEnv } from "./people.ts";
import type { Person } from "./people.ts";

const jpeg = (...inside: Array<number>) =>
	new Uint8Array([0xff, 0xd8, 0xff, ...inside, 0xff, 0xd9]);
const unanswered = () => look.mockRejectedValue(new NoVerdict("busy"));

beforeEach(async () => {
	look.mockReset().mockResolvedValue(clears);
	mail.mockReset().mockResolvedValue({ messageId: "m" });
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	await env.DB.batch([
		env.DB.prepare("DELETE FROM photo_checks"),
		env.DB.prepare("DELETE FROM photo_check_alarm"),
		env.DB.prepare("DELETE FROM photo_check_counts"),
		env.DB.prepare("INSERT OR IGNORE INTO photo_checking (only) VALUES (1)"),
	]);
});
afterEach(() => {
	vi.restoreAllMocks();
	look.mockReset().mockResolvedValue(clears);
});

type Hidden = { id: string; photo: string; why: string; asked: boolean };
type Open = {
	entries: Array<{ body: { photos: Array<string> }; hiddenPhotos?: Array<Hidden> }>;
	people: Array<{ id: string; photo: string | null }>;
};
const position = { latitude: 40, longitude: 10 };

/** Saves Ada's visit in these lists, then sends its photo as her phone does. */
async function visit(ada: Person, lists: Array<string>, changedAt = 1) {
	const body = { place: { name: "Place", position }, photos: ["p.jpg"], lists };
	const changes = [{ id: "v", kind: "visit", changedAt, body }];
	expect(await ada.status("POST", "/diary/changes", { changes })).toBe(204);
}
const send = async (ada: Person, photo = jpeg(1)) =>
	expect(await ada.status("PUT", "/diary/visits/v/photos/p.jpg", photo)).toBe(204);

/** Ada's list with Ben in it, a public one, and a stranger. */
async function people() {
	const [ada, ben, eve] = [await person("Ada"), await person("Ben"), await person("Eve")];
	const [us, open] = [await ada.make("Us"), await ada.make("Open", "public")];
	expect(await join(ben, await ada.link(us))).toBe(200);
	return { ada, ben, eve, us, open };
}
type People = Awaited<ReturnType<typeof people>>;

const names = async (who: Person, path: string) => {
	const { entries } = await (await who.call("GET", path)).json<Open>();
	return entries[0]?.body.photos.length;
};

/** What each of them gets of the photo, by its name and by its file, everywhere it could show. */
async function seen({ ada, ben, eve, us, open }: People) {
	const covers = async (who: Person) => {
		const near = await who.call("GET", "/public/lists?latitude=40&longitude=10&km=5");
		const { lists } = await near.json<{ lists: Array<{ id: string; photos: Array<object> }> }>();
		return lists.find(({ id }) => id === open)?.photos.length;
	};
	const file = `people/${ada.id}/visits/v/photos/p.jpg`;
	const [inList, inPublic] = [`/lists/${us}`, `/public/lists/${open}`];
	const of = async (who: Person, first: string) => [
		await names(who, first === inList ? `${inList}/entries` : inPublic),
		await who.status("GET", `${first}/${file}`),
	];
	return {
		others: [...(await of(ben, inList)), ...(await of(eve, inPublic)), await covers(eve)],
		author: [...(await of(ada, inList)), ...(await of(ada, inPublic)), await covers(ada)],
	};
}
const all = [1, 200, 1, 200, 1];
const none = [0, 404, 0, 404, 0];

const hidden = async (who: Person, path: string) =>
	(await (await who.call("GET", path)).json<Open>()).entries[0]?.hiddenPhotos;
/** As if all of them were shared before there were checks. */
const fromBefore = () =>
	env.DB.prepare(
		"UPDATE photo_checks SET state = 'old', version = NULL, hash = NULL, due_at = 0",
	).run();

const at = (minute: number) => new Date(Date.UTC(2026, 11, 26, 12, minute));
const everyMinute = (minute = 1) =>
	app.scheduled(
		createScheduledController({ cron: "* * * * *", scheduledTime: at(minute) }),
		testEnv,
		createExecutionContext(),
	);
const letPass = (minutes: number) =>
	env.DB.prepare(
		`UPDATE photo_checks SET due_at = due_at - ?1, since = since - ?1, checked_at = checked_at - ?1`,
	)
		.bind(minutes * 60)
		.run();
const states = async () => {
	const { results } = await env.DB.prepare("SELECT state FROM photo_checks ORDER BY state").all();
	return results.map(({ state }) => state);
};

/** Runs a command on the tests' own database. */
async function type(words: string) {
	const printed: Array<string> = [];
	const isDone = await run(words.split(" "), {
		query: async (_, steps) =>
			(
				await env.DB.batch<Record<string, string | number | null>>(
					steps.map(({ sql, params = [] }) => env.DB.prepare(sql).bind(...params)),
				)
			).map(({ results }) => results),
		ask: async () => "yes",
		print: (line) => printed.push(line),
	});
	return { isDone, text: printed.join("\n") };
}
const switchTo = (words: string) => type(`live check-photos ${words}`);

it("shows a shared photo to others only once a computer has cleared it", async () => {
	const those = await people();
	unanswered();
	await visit(those.ada, [those.us, those.open]);
	await send(those.ada);
	expect(await seen(those)).toEqual({ others: none, author: all });

	look.mockResolvedValue(clears);
	await letPass(10);
	await everyMinute();
	expect(await seen(those)).toEqual({ others: all, author: all });
	expect(await states()).toEqual(["clear"]);
	expect(look).toHaveBeenLastCalledWith(jpeg(1));
});

it("checks a photo whose visit goes public once its author accepts the rules", async () => {
	const { ada, eve, open } = await people();
	const ask = (path: string, body: object) =>
		request("POST", path, ada.key, body, { "Can-Accept-Rules": "yes" });
	const body = { place: { name: "Place", position }, photos: ["p.jpg"], lists: [open] };
	const changes = [{ id: "v", kind: "visit", changedAt: Date.now(), body }];
	const list = `/public/lists/${open}`;
	const photo = `${list}/people/${ada.id}/visits/v/photos/p.jpg`;
	const seenBy = async (who: Person) => [await names(who, list), await who.status("GET", photo)];

	expect((await ask("/diary/changes", { changes })).status).toBe(204);
	await send(ada);
	expect(await seenBy(eve)).toEqual([undefined, 404]);
	expect(look).not.toHaveBeenCalled();

	unanswered();
	expect((await ask("/me/rules", { version: rulesVersion })).status).toBe(200);
	expect(look).toHaveBeenCalledTimes(1);
	expect(await states()).toEqual(["waiting"]);
	expect(await seenBy(eve)).toEqual([0, 404]);
	expect(await seenBy(ada)).toEqual([1, 200]);

	look.mockResolvedValue(clears);
	await letPass(10);
	await everyMinute();
	expect(await seenBy(eve)).toEqual([1, 200]);
});

it("never sends a private photo anywhere", async () => {
	const { ada } = await people();
	const own = await ada.make("Mine", "me");
	await visit(ada, [own]);
	await send(ada);
	await visit(ada, [], 2);
	await everyMinute(0);
	expect(look).not.toHaveBeenCalled();
	expect(await states()).toEqual([]);
});

it("checks photos when their list is shared, and leaves those made private meanwhile", async () => {
	const { ada } = await people();
	const own = await ada.make("Mine", "me");
	const share = (audience: string) =>
		ada.status("PUT", `/lists/${own}`, { name: "Mine", audience });
	await visit(ada, [own]);
	await send(ada);
	unanswered();
	expect(await share("people")).toBe(204);
	expect(look).toHaveBeenCalledTimes(1);

	look.mockReset().mockResolvedValue(clears);
	expect(await share("me")).toBe(204);
	await letPass(10);
	await everyMinute();
	expect(look).not.toHaveBeenCalled();
	expect(await share("public")).toBe(204);
	expect(look).toHaveBeenCalledTimes(1);
	expect(await states()).toEqual(["clear"]);
});

it("checks a visit's photos when it joins a list later", async () => {
	const those = await people();
	await visit(those.ada, []);
	await send(those.ada);
	expect(look).not.toHaveBeenCalled();
	await visit(those.ada, [those.us, those.open], 2);
	expect(look).toHaveBeenCalledTimes(1);
	expect((await seen(those)).others).toEqual(all);
});

it("hides one that is flagged, and tells its author", async () => {
	const those = await people();
	const { ada, ben, us, open } = those;
	look.mockResolvedValue(flags);
	await visit(ada, [us, open]);
	await send(ada);
	expect(await seen(those)).toEqual({ others: none, author: all });
	const told = [{ id: expect.any(String), photo: "p.jpg", why: "flagged", asked: false }];
	expect(await hidden(ada, `/lists/${us}/entries`)).toEqual(told);
	expect(await hidden(ada, `/public/lists/${open}`)).toEqual(told);
	expect(await hidden(ben, `/lists/${us}/entries`)).toBeUndefined();
	expect(await hidden(ben, `/public/lists/${open}`)).toBeUndefined();
	// It isn't tried again by itself.
	await letPass(60 * 24 * 7);
	await everyMinute(0);
	expect(look).toHaveBeenCalledTimes(1);
});

it("tells only its author that a photo waits, once that takes long, or couldn't be read", async () => {
	const { ada, ben, us, open } = await people();
	unanswered();
	await visit(ada, [us, open]);
	await send(ada);
	expect(await ada.status("PUT", "/me/photo", jpeg(1))).toBe(200);
	const face = async () =>
		(await (await ada.call("GET", "/me")).json<{ photoHidden: Hidden | null }>()).photoHidden?.why;
	const told = async (who: Person) => [
		(await hidden(who, `/lists/${us}/entries`))?.map(({ why }) => why),
		(await hidden(who, `/public/lists/${open}`))?.map(({ why }) => why),
	];
	expect([await told(ada), await face()]).toEqual([[undefined, undefined], undefined]);
	await letPass(1);
	expect([await told(ada), await face()]).toEqual([[["waiting"], ["waiting"]], "waiting"]);
	expect(await told(ben)).toEqual([undefined, undefined]);

	look.mockRejectedValue(new NoVerdict("not_a_picture", true));
	await letPass(60);
	await everyMinute();
	expect([await told(ada), await face()]).toEqual([[["failed"], ["failed"]], "failed"]);
	expect(await told(ben)).toEqual([undefined, undefined]);
	expect((await switchTo("off")).isDone).toBe(true);
	expect([await told(ada), await face()]).toEqual([[undefined, undefined], undefined]);
});

it("checks another picture under the same name again", async () => {
	const those = await people();
	const { ada } = those;
	await visit(ada, [those.us, those.open]);
	await send(ada);
	expect((await seen(those)).others).toEqual(all);
	// Before the database hears of it, the file alone has changed.
	const key = `people/${ada.id}/visits/v/p.jpg`;
	await env.PHOTOS.put(key, jpeg(2));
	expect((await seen(those)).others).toEqual([1, 404, 1, 404, 1]);

	look.mockResolvedValue(flags);
	await send(ada, jpeg(2));
	expect((await seen(those)).others).toEqual(none);
});

it("keeps the answer when a phone sends the same file again", async () => {
	const those = await people();
	const { ada, us, open } = those;
	await visit(ada, [us, open]);
	await send(ada);
	expect(look).toHaveBeenCalledTimes(1);
	await send(ada);
	expect((await seen(those)).others).toEqual(all);
	look.mockResolvedValue(flags);
	await send(ada, jpeg(2));
	await send(ada, jpeg(2));
	expect(await states()).toEqual(["flagged"]);
	expect(look).toHaveBeenCalledTimes(2);

	// Nor does one from before the checks wait for it, unless it is another picture.
	await fromBefore();
	unanswered();
	await send(ada, jpeg(2));
	expect((await seen(those)).others).toEqual(all);
	await send(ada, jpeg(3));
	expect((await seen(those)).others).toEqual(none);
});

it("doesn't give one picture the answer about another that arrived meanwhile", async () => {
	const those = await people();
	const { ada } = those;
	await visit(ada, [those.us, those.open]);
	look.mockImplementationOnce(async () => {
		look.mockRejectedValueOnce(new NoVerdict("busy"));
		await send(ada, jpeg(2));
		return clears;
	});
	await send(ada, jpeg(1));
	expect(await states()).toEqual(["waiting"]);
	expect((await seen(those)).others).toEqual(none);
});

it("checks someone's own photo, which they see meanwhile", async () => {
	const { ada, ben, eve, us, open } = await people();
	const faces = async () => {
		const [mine, theirs, outside] = [await ada.read(), await ben.read(), eve];
		const inPublic = await (await outside.call("GET", `/public/lists/${open}`)).json<Open>();
		const profile = await (
			await eve.call("GET", `/public/people/${ada.id}`)
		).json<{
			photo: string | null;
		}>();
		const faceIn = (list?: { people: Open["people"] }) =>
			typeof list?.people.find(({ id }) => id === ada.id)?.photo;
		return [
			faceIn(mine.lists.find(({ id }) => id === us)),
			await ada.status("GET", "/me/photo"),
			faceIn(theirs.lists[0]),
			await ben.status("GET", `/people/${ada.id}/photo`),
			faceIn(inPublic),
			typeof profile.photo,
			await eve.status("GET", `/public/lists/${open}/people/${ada.id}/photo`),
		];
	};
	const unseen = ["string", 200, "object", 404, "object", "object", 404];
	look.mockResolvedValue(flags);
	expect(await ada.status("PUT", "/me/photo", jpeg(1))).toBe(200);
	expect(await faces()).toEqual(unseen);
	expect(await (await ada.call("GET", "/me")).json()).toMatchObject({
		photoHidden: { photo: expect.any(String), why: "flagged", asked: false },
	});

	look.mockResolvedValue(clears);
	expect(await ada.status("PUT", "/me/photo", jpeg(2))).toBe(200);
	expect(await faces()).toEqual(["string", 200, "string", 200, "string", "string", 200]);
	expect(await (await ada.call("GET", "/me")).json()).toMatchObject({ photoHidden: null });
	expect(await ada.status("DELETE", "/me/photo")).toBe(200);
	expect(await states()).toEqual([]);
});

const waiting = "Shared photos are waiting to be checked";
it("keeps photos hidden while nothing answers, and sends one email", async () => {
	const those = await people();
	await visit(those.ada, [those.us, those.open]);
	look.mockRejectedValue(new NoVerdict("down"));
	await send(those.ada);
	await everyMinute(0);
	expect(mail).not.toHaveBeenCalled();
	for (let hour = 0; hour < 30; hour += 1) {
		await letPass(60);
		await everyMinute(0);
	}
	expect(mail).toHaveBeenCalledTimes(1);
	expect(mail).toHaveBeenCalledWith(expect.objectContaining({ subject: waiting }));
	expect(await states()).toEqual(["waiting"]);
	expect((await seen(those)).others).toEqual(none);

	look.mockResolvedValue(clears);
	await letPass(60);
	await everyMinute(0);
	expect((await seen(those)).others).toEqual(all);
	// The next trouble is worth another email, but not on the same day.
	const trouble = async (picture: number) => {
		look.mockRejectedValue(new NoVerdict("down"));
		await send(those.ada, jpeg(picture));
		await letPass(61);
		await everyMinute(0);
	};
	await trouble(2);
	expect(mail).toHaveBeenCalledTimes(1);
	look.mockResolvedValue(clears);
	await letPass(61);
	await env.DB.prepare("UPDATE photo_check_alarm SET told_at = told_at - 86400").run();
	await everyMinute(0);
	await trouble(3);
	expect(mail).toHaveBeenCalledTimes(2);
});

it("tries the email again if it didn't leave", async () => {
	const those = await people();
	await visit(those.ada, [those.us]);
	unanswered();
	await send(those.ada);
	await letPass(61);
	mail.mockRejectedValueOnce(new Error("no"));
	await everyMinute(0);
	await everyMinute(0);
	await everyMinute(0);
	expect(mail).toHaveBeenCalledTimes(2);
});

it("gives up on a photo that can't be read, but not while nothing else can", async () => {
	const { ada, us } = await people();
	await visit(ada, [us]);
	look.mockRejectedValue(new NoVerdict("unknown"));
	await send(ada);
	for (let time = 0; time < 6; time += 1) {
		await letPass(61);
		await everyMinute();
	}
	expect(await states()).toEqual(["waiting"]);
	// Someone else's goes well.
	look.mockResolvedValueOnce(clears);
	await (await person("Kim")).call("PUT", "/me/photo", jpeg(3));
	await letPass(59);
	await env.DB.prepare("UPDATE photo_checks SET due_at = 0 WHERE state = 'waiting'").run();
	await everyMinute();
	expect(await states()).toEqual(["clear", "failed"]);

	// A broken file is known at once.
	look.mockRejectedValue(new NoVerdict("not_a_picture", true));
	await send(ada, jpeg(4));
	expect(await states()).toEqual(["clear", "failed"]);
});

it("goes on showing photos from before the checks until each has had its turn", async () => {
	const those = await people();
	const { ada, us, open } = those;
	await visit(ada, [us, open]);
	await send(ada);
	await fromBefore();
	expect((await seen(those)).others).toEqual(all);
	look.mockClear();
	await everyMinute(1);
	expect(look).not.toHaveBeenCalled();
	unanswered();
	await everyMinute(10);
	expect((await seen(those)).others).toEqual(all);
	look.mockResolvedValue(flags);
	await letPass(60);
	await everyMinute(20);
	expect((await seen(those)).others).toEqual(none);

	// Shared with more people, one of them waits like a new one.
	await fromBefore();
	unanswered();
	const more = await ada.make("More", "public");
	await visit(ada, [us, open, more], 2);
	expect((await seen(those)).others).toEqual(none);
});

it("lets go of the answer with the photo, and with the account", async () => {
	const { ada, us } = await people();
	await visit(ada, [us]);
	await send(ada);
	expect(await ada.status("PUT", "/me/photo", jpeg(1))).toBe(200);
	expect(await states()).toEqual(["clear", "clear"]);
	const changes = [{ id: "v", kind: "visit", changedAt: 5, body: null }];
	expect(await ada.status("POST", "/diary/changes", { changes })).toBe(204);
	expect(await states()).toEqual(["clear"]);
	expect(await ada.status("POST", "/me/delete", {})).toBe(204);
	expect(await states()).toEqual([]);
});

it("keeps for a report only what others could see", async () => {
	const { ada, ben, us } = await people();
	const report = async () => {
		const id = crypto.randomUUID();
		const what = { reason: "other", personId: ada.id, listId: us, entryId: "v" };
		expect(await ben.status("PUT", `/reports/${id}`, what)).toBe(204);
		const kept = await env.DB.prepare(
			"SELECT kept ->> '$.photos' AS photos FROM reports WHERE id = ?",
		)
			.bind(id)
			.first("photos");
		await env.DB.prepare("DELETE FROM reports").run();
		const file = await env.PHOTOS.head(`people/${ada.id}/reports/${id}/p.jpg`);
		return [kept, file !== null];
	};
	await visit(ada, [us]);
	await send(ada);
	expect(await report()).toEqual(['["p.jpg"]', true]);
	look.mockResolvedValue(flags);
	await send(ada, jpeg(2));
	expect(await report()).toEqual(["[]", false]);
});

it("lets someone ask us to look again, and us clear the photo", async () => {
	const those = await people();
	const { ada, ben, us, open } = those;
	look.mockResolvedValue(flags);
	await visit(ada, [us, open]);
	await send(ada);
	const mine = async () =>
		(await (await ada.call("GET", `/lists/${us}/entries`)).json<Open>()).entries[0]
			?.hiddenPhotos?.[0];
	const id = (await mine())?.id ?? "";
	expect((await type("live photos")).text).toBe("Nobody is waiting for us to look again.");
	expect(await ben.status("PUT", `/photo-checks/${id}/asked`)).toBe(404);
	expect(await ada.status("PUT", `/photo-checks/${id}/asked`)).toBe(204);
	expect(await mine()).toMatchObject({ asked: true });
	const { text } = await type("live photos");
	expect(text).toContain(`people/${ada.id}/visits/v/p.jpg`);
	expect(text).toContain(`show-photo ${id}`);

	// Kept hidden, it is off our list, and its author may ask again.
	expect((await type(`live keep-hidden ${id}`)).isDone).toBe(true);
	expect(await mine()).toMatchObject({ asked: false });
	expect((await seen(those)).others).toEqual(none);
	expect((await type(`live show-photo ${id}`)).isDone).toBe(true);
	expect((await seen(those)).others).toEqual(all);
	expect(await mine()).toBeUndefined();
	expect((await type(`live show-photo ${id}`)).isDone).toBe(false);
	// Only that very picture was cleared.
	await send(ada, jpeg(9));
	expect((await seen(those)).others).toEqual(none);
});

/** As if that many had been looked at this month. */
const spend = (asked: number) =>
	env.DB.prepare("INSERT OR REPLACE INTO photo_check_counts VALUES (strftime('%Y-%m', 'now'), ?)")
		.bind(asked)
		.run();

it("hides and sends nothing until we switch it on, and what waits once it is off", async () => {
	const those = await people();
	const { ada, us, open } = those;
	expect((await switchTo("on")).text).toBe("Checking photos is on already.");
	expect((await switchTo("maybe")).isDone).toBe(false);
	expect((await switchTo("off")).isDone).toBe(true);
	look.mockResolvedValue(flags);
	await visit(ada, [us, open]);
	expect(await ada.status("PUT", "/me/photo", jpeg(1))).toBe(200);
	await send(ada);
	await send(ada, jpeg(2));
	await everyMinute(0);
	expect(look).not.toHaveBeenCalled();
	expect(await seen(those)).toEqual({ others: all, author: all });
	expect(await states()).toEqual(["old", "old"]);
	// Even one that the database never heard of.
	await env.DB.prepare("DELETE FROM photo_checks").run();
	expect((await seen(those)).others).toEqual(all);

	await visit(ada, [], 2);
	await visit(ada, [us, open], 3);
	expect((await switchTo("on")).isDone).toBe(true);
	expect((await seen(those)).others).toEqual(all);
	await everyMinute(0);
	expect(look).toHaveBeenCalledTimes(1);
	expect((await seen(those)).others).toEqual(none);
	expect(await hidden(ada, `/lists/${us}/entries`)).toHaveLength(1);

	// What was flagged stays hidden. What waits doesn't.
	expect((await switchTo("off")).isDone).toBe(true);
	expect((await seen(those)).others).toEqual(none);
	expect(await hidden(ada, `/lists/${us}/entries`)).toHaveLength(1);
	expect((await switchTo("on")).isDone).toBe(true);
	unanswered();
	await send(ada, jpeg(3));
	expect((await seen(those)).others).toEqual(none);
	expect((await switchTo("off")).isDone).toBe(true);
	expect((await seen(those)).others).toEqual(all);
});

it("keeps photos hidden, uncounted, if the key goes missing once it is on", async () => {
	const those = await people();
	vi.spyOn(service, "isReady").mockReturnValue(false);
	await visit(those.ada, [those.us, those.open]);
	await send(those.ada);
	await letPass(61);
	await everyMinute(0);
	expect(look).not.toHaveBeenCalled();
	expect((await seen(those)).others).toEqual(none);
	expect(await env.DB.prepare("SELECT 1 FROM photo_check_counts").first()).toBeNull();
	expect(mail).toHaveBeenCalledTimes(1);
});

it("looks at no more in a month than it may, and shows none unchecked", async () => {
	const those = await people();
	const { ada, us, open } = those;
	const count = env.DB.prepare("SELECT asked FROM photo_check_counts");
	const most = Number(env.PHOTO_CHECKS_A_MONTH);
	await visit(ada, [us, open]);
	await spend(most);
	await send(ada);
	expect(look).not.toHaveBeenCalled();
	expect(await count.first("asked")).toBe(most);
	expect((await seen(those)).others).toEqual(none);
	await letPass(61);
	await everyMinute(0);
	expect(mail).toHaveBeenCalledWith(expect.objectContaining({ subject: waiting }));

	// Another month, or a higher limit, lets it through by itself.
	await spend(most - 1);
	await letPass(61);
	await everyMinute();
	expect(await count.first("asked")).toBe(most);
	expect((await seen(those)).others).toEqual(all);

	// Those from before the checks leave the second half to new ones.
	await fromBefore();
	look.mockClear();
	await spend(Math.floor(most / 2));
	await everyMinute(0);
	expect(look).not.toHaveBeenCalled();
	expect((await seen(those)).others).toEqual(all);
});

it.each(["", "0", "many", undefined])("looks at nothing when the limit is %j", async (limit) => {
	const { ada, us } = await people();
	unanswered();
	await visit(ada, [us]);
	await send(ada);
	look.mockReset().mockResolvedValue(clears);
	await letPass(61);
	await checkPhotos(Object.assign({}, env, { PHOTO_CHECKS_A_MONTH: limit }));
	expect(look).not.toHaveBeenCalled();
	expect(await states()).toEqual(["waiting"]);
});
