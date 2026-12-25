import { generateKeyPairSync } from "node:crypto";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

// Made up for each run, so that no test can ever use the real one.
const { privateKey } = generateKeyPairSync("ec", {
	namedCurve: "P-256",
	privateKeyEncoding: { type: "pkcs8", format: "pem" },
	publicKeyEncoding: { type: "spki", format: "pem" },
});

export default defineConfig({
	plugins: [
		cloudflareTest(async () => ({
			config: true,
			miniflare: {
				bindings: {
					APPLE_PRIVATE_KEY: privateKey,
					APNS_PRIVATE_KEY: privateKey,
					CONTACT_INBOX: "us@example.com",
					TEST_MIGRATIONS: await readD1Migrations(`${import.meta.dirname}/migrations`),
				},
			},
		})),
	],
	test: { setupFiles: ["./test/apply-migrations.ts"] },
});
