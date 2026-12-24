import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// "staging" is the test server, with its own database and photos. Everything else is the live one.
// A pull request that changes this folder goes to the test server by itself. Merging it goes live.
// Places are public and the app never writes them, so both use the same ones.
export default defineConfig(({ mode }) => {
	const isTest = mode === "staging";
	return {
		worker: {
			name: isTest ? "tastediary-staging" : "tastediary",
			compatibilityDate: "2026-12-17",
			entrypoint,
			observability: {
				enabled: true,
				// A places address names the 3 km square someone is in, and we never store that. Request
				// logs, traces and issues all record addresses, so only what our code logs is kept.
				logs: { enabled: true, invocationLogs: false },
				traces: { enabled: false },
				issues: { enabled: false },
			},
			env: {
				DB: isTest
					? bindings.d1({ name: "tastediary-staging", id: "b63a076c-76b6-44a3-a39d-26a33e82ad33" })
					: bindings.d1({ name: "tastediary", id: "b1394878-f347-4886-b7c2-0fd716cec4f5" }),
				PHOTOS: bindings.r2({ name: isTest ? "photos-staging" : "photos" }),
				PLACES: bindings.r2({ name: "places" }),
				// Who a sign-in must be for. Both are public names, not secrets.
				APPLE_CLIENT_ID: bindings.text("com.tastediary.app"),
				APPLE_TEAM_ID: bindings.text("LT44KP8XJX"),
				APPLE_KEY_ID: bindings.text("R8AFVNBN6F"),
				// Set by hand on each server. See "Secrets" in docs/architecture.md.
				APPLE_PRIVATE_KEY: bindings.secret(),
				GOOGLE_CLIENT_ID: bindings.text(
					"618847436398-9gsq0nv8ugo4chehnjc90dnrsmendjv0.apps.googleusercontent.com",
				),
				SIGN_IN_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2002" : "2001",
					simple: { limit: 30, period: 60 },
				}),
				CHANGE_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2004" : "2003",
					simple: { limit: 60, period: 60 },
				}),
			},
		},
	};
});
