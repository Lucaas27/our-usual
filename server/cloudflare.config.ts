import { bindings, defineConfig, triggers } from "cf/config";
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
			// The live server also answers at tastediary.lucasgomes.dev. That name is attached by hand and is
			// not in `domains` here, because every deploy would then set it again, and the key that deploys
			// may not. Naming a domain here would also switch workers.dev off, which older versions of the
			// app and the map depend on, unless this says otherwise. See docs/our-own-address.md.
			workersDev: true,
			// Only the newest version answers. Older ones are kept for going back, without an address.
			previewUrls: false,
			// Looks for reports that have waited too long, three times a day, and clears away what the
			// privacy policy says goes. Only on the live server, because nobody answers what is reported on
			// the test one. Every minute it also checks a few shared photos that still wait. The test one
			// does that only after a request.
			triggers: isTest
				? []
				: [
						triggers.scheduled({ schedule: "0 7,13,19 * * *" }),
						// `everyMinute` in src/photo-checks.ts.
						triggers.scheduled({ schedule: "* * * * *" }),
					],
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
				// The most shared photos that Google looks at for us in a calendar month, in UTC, every try
				// counted. Past it, new ones stay hidden from others. After the first 1,000, each 1,000 cost
				// $1.50.
				PHOTO_CHECKS_A_MONTH: bindings.text(isTest ? "200" : "5000"),
				// Which version is running, so that /health can say it.
				VERSION: bindings.versionMetadata(),
				// The oldest version of the app that still works. Read docs/old-versions.md before raising
				// it. The test server takes them all, because a development build always says 1.0.0.
				OLDEST_APP: bindings.text(isTest ? "0.0.0" : "0.0.0"),
				// Who a sign-in must be for. Both are public names, not secrets.
				APPLE_CLIENT_ID: bindings.text("com.tastediary.app"),
				APPLE_TEAM_ID: bindings.text("LT44KP8XJX"),
				// The test server runs code nobody has reviewed yet, so it never gets the live one's keys.
				APPLE_KEY_ID: bindings.text(isTest ? "7DKHJ7RPM5" : "R8AFVNBN6F"),
				// Set by hand on each server. See "Secrets" in docs/architecture.md.
				APPLE_PRIVATE_KEY: bindings.secret(),
				// For notifications. Phones with a development build are on Apple's own test service.
				APNS_HOST: bindings.text(isTest ? "api.sandbox.push.apple.com" : "api.push.apple.com"),
				APNS_KEY_ID: bindings.text(isTest ? "B3WPC67J5P" : "A4HF6V4W86"),
				APNS_PRIVATE_KEY: bindings.secret(),
				// Where messages and reports go. Set by hand on each server, like the key above.
				CONTACT_INBOX: bindings.secret(),
				// Who those emails say they are from, so that a test is never taken for a real person.
				MAIL_NAME: bindings.text(isTest ? "TasteDiary test" : "TasteDiary"),
				EMAIL: bindings.sendEmail({ allowedSenderAddresses: ["tastediary@lucasgomes.dev"] }),
				GOOGLE_CLIENT_ID: bindings.text(
					"618847436398-9gsq0nv8ugo4chehnjc90dnrsmendjv0.apps.googleusercontent.com",
				),
				SIGN_IN_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2002" : "2001",
					simple: { limit: 30, period: 60 },
				}),
				SIGN_IN_CODE_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2018" : "2017",
					simple: { limit: 10, period: 60 },
				}),
				PLACES_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2014" : "2013",
					simple: { limit: 300, period: 60 },
				}),
				// Well above the 12 times a minute that deploy.sh asks /health.
				PAGE_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2016" : "2015",
					simple: { limit: 60, period: 60 },
				}),
				READ_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2020" : "2019",
					simple: { limit: 120, period: 60 },
				}),
				CHANGE_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2004" : "2003",
					simple: { limit: 60, period: 60 },
				}),
				PHOTO_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2012" : "2011",
					simple: { limit: 300, period: 60 },
				}),
				NOTICE_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2010" : "2009",
					simple: { limit: 5, period: 60 },
				}),
				CONTACT_LIMIT: bindings.rateLimit({
					namespace: isTest ? "2006" : "2005",
					simple: { limit: 3, period: 60 },
				}),
				CONTACT_LIMIT_IN_ALL: bindings.rateLimit({
					namespace: isTest ? "2008" : "2007",
					simple: { limit: 20, period: 60 },
				}),
			},
		},
	};
});
