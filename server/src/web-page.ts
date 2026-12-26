// What the server's pages of words share: the terms, and help and safety. The privacy policy looks
// the same, and has its own copy in privacy-page.ts.

/** Nothing can run on these pages or be fetched by them, and nothing can put them in a frame. */
export const headersOf = (nonce: string) => ({
	"Content-Security-Policy": [
		"default-src 'none'",
		`style-src 'nonce-${nonce}'`,
		"base-uri 'none'",
		"form-action 'none'",
		"frame-ancestors 'none'",
	].join("; "),
	// "no-transform", or Cloudflare could hide the email address behind a script that can't run here.
	"Cache-Control": "no-cache, no-transform",
	"Referrer-Policy": "no-referrer",
	"X-Content-Type-Options": "nosniff",
	// They name a person, so searches for them shouldn't bring them up.
	"X-Robots-Tag": "noindex",
});

/**
 * On an iPhone the words follow its text size, up to twice as large, as they do in the app. The space
 * around them is in pixels, so that it doesn't grow too and leave no room for them.
 */
export const look = `:root { --background: #171b27; --ink: #f3f5fb; --muted: #a9b1c6; --accent: #aebbff; --card: #212738; }
@media (prefers-color-scheme: light) {
	:root { --background: #ffffff; --ink: #171c2b; --muted: #59627a; --accent: #3b4cc0; --card: #eef1f8; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--background); color: var(--ink); font: 1.0625rem/1.55 system-ui, sans-serif; overflow-wrap: break-word; }
@supports (-webkit-touch-callout: none) {
	html { font: -apple-system-body; }
	body { font-size: min(1rem, 34px); }
}
main { max-width: 40rem; margin: 0 auto; padding: 48px 20px 64px; }
h1 { margin: 0 0 4px; font-size: min(1.765em, 11vw); line-height: 1.2; }
h2 { margin: 36px 0 8px; font-size: min(1.176em, 10vw); line-height: 1.3; }
p { margin: 0 0 12px; }
ul, ol { margin: 0 0 12px; padding-left: min(1.25em, 26px); }
li { margin-bottom: 6px; }
a { color: var(--accent); }
a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.date { margin-bottom: 24px; color: var(--muted); }`;
