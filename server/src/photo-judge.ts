import { google } from "./photo-judge-google.ts";

// What a service that looks at photos must be able to do. It isn't told whose photo it is, or where
// it is kept. To change service, write another `Service` and name it here.

/** `said` is the service's own answer in a few words, such as "adult LIKELY, racy POSSIBLE". */
export type Verdict = { isFlagged: boolean; said: string };
export type Service = {
	/** Whether it has what it needs, such as a key. Until then nothing is sent to it, or counted. */
	isReady: (env: Cloudflare.Env) => boolean;
	/** Gives its verdict, or throws, if possible a `NoVerdict`. */
	judge: (env: Cloudflare.Env, photo: Uint8Array) => Promise<Verdict>;
};

export const service: Service = { ...google };
