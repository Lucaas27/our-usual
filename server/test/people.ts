import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { hashOf, newKey } from "../src/keys.ts";
import { service } from "../src/photo-judge.ts";
import type { Verdict } from "../src/photo-judge.ts";

export type List = {
	id: string;
	name: string;
	audience: string;
	ownerId: string;
	/** Links that nobody has used, for its owner only. */
	links: number;
	/** What others added since this person last looked. */
	news: number;
	people: Array<{ id: string; name: string | null; photo: string | null; joined: boolean }>;
};
type Answer = {
	lists: Array<List>;
	invitations: Array<{ id: string; name: string; from: string }>;
};

/** Stands in for sending an email, so that no test ever does. */
export const mail = vi.fn<(message: object) => Promise<EmailSendResult>>();
/** Stands in for the service that looks at photos. It clears each, unless a test says otherwise. */
export const look = vi.fn<(photo: Uint8Array) => Promise<Verdict>>();
export const clears: Verdict = { isFlagged: false, said: "fine" };
export const flags: Verdict = { isFlagged: true, said: "not fine" };
look.mockResolvedValue(clears);
service.isReady = () => true;
service.judge = async (_env, photo) => look(photo);
export const testEnv = { ...env, EMAIL: { send: mail } };

let calls = 0;
export async function request(
	method: string,
	path: string,
	key?: string,
	body?: unknown,
	more: Record<string, string> = {},
) {
	const context = createExecutionContext();
	const response = await app.request(
		path,
		{
			method,
			headers: {
				"CF-Connecting-IP": `lists-${(calls += 1)}`,
				...(key && { Authorization: `Bearer ${key}` }),
				...more,
			},
			body: ArrayBuffer.isView(body) ? body : body === undefined ? undefined : JSON.stringify(body),
		},
		testEnv,
		context,
	);
	// Notifications go out after the answer.
	await waitOnExecutionContext(context);
	return response;
}

/** Someone who is already signed in. Their account is a week old, so that their photos show. */
export async function person(name: string, { isNew = false } = {}) {
	const id = crypto.randomUUID();
	const key = newKey();
	await env.DB.batch([
		env.DB.prepare(
			"INSERT INTO people (id, name, created_at) VALUES (?, ?, unixepoch() - ? * 86400)",
		).bind(id, name, isNew ? 0 : 7),
		env.DB.prepare("INSERT INTO sessions (key_hash, person_id) VALUES (?, ?)").bind(
			await hashOf(key),
			id,
		),
	]);
	const call = (method: string, path: string, body?: unknown) => request(method, path, key, body);
	const status = async (method: string, path: string, body?: unknown) =>
		(await call(method, path, body)).status;
	return {
		id,
		key,
		call,
		status,
		read: async () => (await call("GET", "/lists")).json<Answer>(),
		make: async (listName = "Us", audience = "people") => {
			const list = crypto.randomUUID();
			expect(await status("PUT", `/lists/${list}`, { name: listName, audience })).toBe(204);
			return list;
		},
		link: async (list: string) => {
			const response = await call("POST", `/lists/${list}/links`);
			expect(response.status).toBe(200);
			return (await response.json<{ code: string }>()).code;
		},
	};
}
export type Person = Awaited<ReturnType<typeof person>>;
export const join = (who: Person, code: string) => who.status("POST", `/invitations/${code}/join`);
