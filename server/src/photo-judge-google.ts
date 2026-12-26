import { NoVerdict } from "./no-verdict.ts";
import type { Service } from "./photo-judge.ts";

declare global {
	namespace Cloudflare {
		interface Env {
			/**
			 * An API key of ours that may only use Google's Cloud Vision API. It isn't in
			 * cloudflare.config.ts, because a deploy fails when a secret named there isn't set.
			 */
			GOOGLE_VISION_KEY?: string;
		}
	}
}

// Google Cloud Vision's SafeSearch. This request is answered at once, and Google says that such a
// photo is only kept in memory. The requests with "async" in their name do store it, so don't use
// them. It doesn't recognise known images of abuse.
// https://docs.cloud.google.com/vision/docs/data-usage
const address = "https://vision.googleapis.com/v1/images:annotate";
const patience = 20_000;

/** What it can say of each kind, from the least likely to the most. */
const levels = ["VERY_UNLIKELY", "UNLIKELY", "POSSIBLE", "LIKELY", "VERY_LIKELY"];
/**
 * `adult` covers nudity and sexual acts, but it only found some nudes "possible". `racy` also covers
 * swimwear and close-ups, and found bread "likely", so that one counts only at its highest.
 */
const enoughAdult = levels.indexOf("LIKELY");
const enoughRacy = levels.indexOf("VERY_LIKELY");
/** `INVALID_ARGUMENT`, which it says of a picture that it can't read. */
const badPicture = 3;

export const google: Service = {
	isReady: (env) => Boolean(env.GOOGLE_VISION_KEY),
	judge: async (env, photo) => {
		// Put together by hand, because `JSON.stringify` would go through the whole photo once more.
		const body = `{"requests":[{"image":{"content":"${photo.toBase64()}"},"features":[{"type":"SAFE_SEARCH_DETECTION"}]}]}`;
		const response = await fetch(address, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				// Never in the address, which may be recorded on the way.
				"X-Goog-Api-Key": env.GOOGLE_VISION_KEY ?? "",
			},
			body,
			// Another address must not get the key or the photo.
			redirect: "manual",
			signal: AbortSignal.timeout(patience),
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new NoVerdict(`http_${response.status}`);
		}
		const { responses }: { responses?: unknown } = fieldsOf(await response.json());
		const first: unknown = Array.isArray(responses) ? responses[0] : undefined;
		const { error, safeSearchAnnotation }: { error?: unknown; safeSearchAnnotation?: unknown } =
			fieldsOf(first);
		if (error) {
			const { code }: { code?: unknown } = fieldsOf(error);
			throw new NoVerdict(`google_${Number(code)}`, code === badPicture);
		}
		const { adult, racy }: { adult?: unknown; racy?: unknown } = fieldsOf(safeSearchAnnotation);
		const [howAdult, howRacy] = [levels.indexOf(String(adult)), levels.indexOf(String(racy))];
		if (howAdult < 0 || howRacy < 0) {
			throw new NoVerdict("unreadable_answer");
		}
		return {
			isFlagged: howAdult >= enoughAdult || howRacy >= enoughRacy,
			said: `adult ${levels[howAdult]}, racy ${levels[howRacy]}`,
		};
	},
};

const fieldsOf = (value: unknown) =>
	typeof value === "object" && value !== null ? { ...value } : {};
