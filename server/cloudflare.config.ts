import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "tastediary",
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
			DB: bindings.d1({ name: "tastediary", id: "b1394878-f347-4886-b7c2-0fd716cec4f5" }),
			PLACES: bindings.r2({ name: "places" }),
		},
	},
});
