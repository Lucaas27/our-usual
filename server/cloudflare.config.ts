import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "our-usual",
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
			DB: bindings.d1({ name: "our-usual", id: "3122bc35-805d-4e64-aaf0-1cb44aa2fbc8" }),
			PLACES: bindings.r2({ name: "places" }),
		},
	},
});
