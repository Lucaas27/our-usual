/** The service couldn't say. It may be down, over its limit, or unable to read the photo. */
export class NoVerdict extends Error {
	constructor(
		/** Its own number or name for the problem. It is logged, so it may hold nothing it was sent. */
		readonly code: string,
		/** Whether trying the same photo again is no use. */
		readonly isPhotosFault = false,
	) {
		super(`No verdict: ${code}`);
	}
}

/** What went wrong, whatever was thrown. */
export const whyNoVerdict = (error: unknown) =>
	error instanceof Error && "code" in error && "isPhotosFault" in error
		? { code: String(error.code), isPhotosFault: error.isPhotosFault === true }
		: { code: "unknown", isPhotosFault: false };
