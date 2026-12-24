/** A key nobody can guess, safe to put in a header. */
export function newKey() {
	return crypto.getRandomValues(new Uint8Array(32)).toBase64({
		alphabet: "base64url",
		omitPadding: true,
	});
}

/** What we store in place of a key. A long random key needs no salt or slow hash. */
export async function hashOf(key: string) {
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
	return new Uint8Array(hash).toHex();
}
