import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { newKey } from "../src/keys.ts";
import { person, request } from "./people.ts";

afterEach(() => {
	vi.restoreAllMocks();
});

/** Everything that answers without a key. Anything else that does has a door open by mistake. */
const open = [
	"GET /.well-known/apple-app-site-association",
	"GET /health",
	"GET /help",
	"GET /invitations/:code",
	"GET /join",
	"GET /places/:version/:square",
	"GET /places/current",
	"GET /privacy",
	"GET /rules",
	"GET /terms",
	"POST /contact",
	"POST /invitations/look",
	"POST /sign-in",
	"POST /sign-in/code",
];

/** Every route the server has, once each. A `use` answers to every method, and isn't a route. */
const routes = [
	...new Set(
		app.routes.flatMap(({ method, path }) => (method === "ALL" ? [] : [`${method} ${path}`])),
	),
].toSorted();

it.each([undefined, newKey()])(
	"answers only the open routes without a good key (%s)",
	async (key) => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const answers = await Promise.all(
			routes.map(async (route) => {
				const [method = "", path = ""] = route.split(" ");
				const response = await request(method, path.replaceAll(/:\w+/g, "x"), key);
				const { error } = await response.json<{ error?: string }>().catch(() => ({ error: "" }));
				return { route, isShut: response.status === 401 && error === "signed_out" };
			}),
		);
		expect(answers.length).toBeGreaterThan(40);
		expect(answers.flatMap(({ route, isShut }) => (isShut ? [] : [route]))).toEqual(open);
	},
);

it("has no route that answers to every method, which the test above would miss", () => {
	// These only look at a request on its way to a route. Add to them with care.
	const passing = app.routes.flatMap(({ method, path }) => (method === "ALL" ? [path] : []));
	expect([...new Set(passing)].toSorted()).toEqual([
		"/*",
		"/blocks/*",
		"/diary/*",
		"/help",
		"/lists/*",
		"/people/*",
		"/photo-checks/*",
		"/places/*",
		"/privacy",
		"/public/*",
		"/reports/*",
		"/rules",
		"/terms",
	]);
});

it("looks up who is asking once, whichever file the route is in", async () => {
	const alex = await person("Alex");
	const list = await alex.make();
	const prepare = vi.spyOn(env.DB, "prepare");
	for (const [method, path, body] of [
		["GET", "/lists"],
		["GET", `/lists/${list}/entries`],
		["PUT", `/lists/${list}/seen`, { at: 1 }],
	] as const) {
		prepare.mockClear();
		expect(await alex.status(method, path, body)).toBeLessThan(300);
		const lookups = prepare.mock.calls.filter(([sql]) => sql.includes("FROM sessions"));
		expect([path, lookups.length]).toEqual([path, 1]);
	}
});
