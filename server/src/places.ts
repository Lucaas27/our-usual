import { Hono } from "hono";
import { notTooManyPlaces } from "./not-too-often.ts";

// Hands out the UK place files that the monthly job publishes. They are public and the same
// for everyone, so there is nothing to check here except the address.

/** A version's files never change, so phones and caches may keep them for good. */
const forGood = "public, max-age=31536000, immutable";

export const places = new Hono<{ Bindings: Cloudflare.Env }>();
places.use(notTooManyPlaces);

/** Which version to use now. */
places.get("/current", async (c) => {
	const file = await c.env.PLACES.get("current.json");
	if (!file) {
		return c.json({ error: "no_places_yet" }, 503, { "Cache-Control": "no-store" });
	}
	return new Response(file.body, {
		headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
	});
});

/** One square, like /places/2026-12-23-1015/4045-2651. */
places.get("/:version/:square", async (c) => {
	const { version, square } = c.req.param();
	if (!/^\d{4}-\d\d-\d\d-\d{4}$/.test(version)) {
		return c.json({ error: "invalid_version" }, 400);
	}
	if (!isSquare(square)) {
		return c.json({ error: "invalid_square" }, 400);
	}

	try {
		return await readSquare(c.env.PLACES, `versions/${version}`, square);
	} catch {
		// Nothing is logged, not even the error: Cloudflare may add the request's address to a log
		// line, and it says where someone is. If the bucket is down, /current fails too and is logged.
		return c.json({ error: "server_error" }, 500, { "Cache-Control": "no-store" });
	}
});

async function readSquare(bucket: R2Bucket, folder: string, square: string) {
	const file = await bucket.get(`${folder}/${square}.json`);
	if (file) {
		// Read in full first, so a failure halfway is caught above. The largest is about 250 KB.
		return new Response(await file.arrayBuffer(), {
			headers: {
				"Content-Type": "application/json",
				"Content-Encoding": "gzip",
				"Cache-Control": forGood,
			},
			// The file is already compressed.
			encodeBody: "manual",
		});
	}

	// Sea and moorland have no file. That's an answer worth keeping, but only for a real version.
	if (!(await bucket.head(`${folder}/about.json`))) {
		return Response.json(
			{ error: "unknown_version" },
			{ status: 404, headers: { "Cache-Control": "no-store" } },
		);
	}
	return Response.json({ places: [] }, { headers: { "Cache-Control": forGood } });
}

/** A column and a row of the map's grid, which has 8,192 of each. See app/src/squares.ts. */
function isSquare(name: string) {
	const parts = /^(0|[1-9]\d{0,3})-(0|[1-9]\d{0,3})$/.exec(name);
	return parts !== null && Number(parts[1]) < 8192 && Number(parts[2]) < 8192;
}
