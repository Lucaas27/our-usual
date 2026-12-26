import { Hono } from "hono";
import { notTooManyPages } from "./not-too-often.ts";

// Tells iPhones that invitation links on our own address belong to our app. iOS then opens the app
// itself, and no other app can claim the link, as one could with tastediary://. Apple fetches this
// file and hands it to phones, so a change can take a day to reach them. It must be answered here,
// without a redirect. The app's side is `associatedDomains` in app/app.json.

export const appLinks = new Hono<{ Bindings: Cloudflare.Env }>();

appLinks.get("/.well-known/apple-app-site-association", notTooManyPages, (c) =>
	c.json(
		{
			applinks: {
				details: [
					{
						appIDs: [`${c.env.APPLE_TEAM_ID}.${c.env.APPLE_CLIENT_ID}`],
						// Only invitations. The other pages open in a browser, for people without the app.
						components: [{ "/": "/join" }],
					},
				],
			},
		},
		200,
		{ "Cache-Control": "public, max-age=3600" },
	),
);
