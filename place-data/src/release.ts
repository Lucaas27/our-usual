import { md5, type Bucket } from "./bucket.ts";
import type { Build, Version } from "./build.ts";

const pointer = "current.json";
const folder = (version: string) => `versions/${version}/`;
const description = (version: string) => `${folder(version)}about.json`;

export async function currentVersion(bucket: Bucket) {
  const text = await bucket.read(pointer);
  return text === undefined ? undefined : (JSON.parse(text) as Version);
}

/**
 * Adds a whole new version next to the old ones, reads it back, and only then points at it.
 * If anything fails before the last line, phones carry on with the version they had.
 */
export async function release({ about, files }: Build, bucket: Bucket) {
  const inside = folder(about.version);
  // Phones and caches keep a version's files for good, so a version is never written twice.
  if ((await bucket.list(inside)).size > 0) {
    throw new Error(`Version ${about.version} already exists`);
  }

  const waiting = [...files];
  const worker = async () => {
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      await bucket.write(`${inside}${next[0]}.json`, next[1], true);
    }
  };
  await Promise.all(Array.from({ length: 40 }, worker));

  const stored = await bucket.list(inside);
  const wrong = [...files].filter(
    ([square, file]) => stored.get(`${inside}${square}.json`) !== md5(file),
  );
  if (wrong.length > 0 || stored.size !== files.size) {
    throw new Error(`${wrong.length} files of version ${about.version} didn't arrive intact`);
  }

  // A version with a description is complete.
  await bucket.write(description(about.version), Buffer.from(JSON.stringify(about)), false);
  await pointAt(about.version, bucket);
}

/** Switches every phone to a complete version, which may be an older one. */
export async function pointAt(version: string, bucket: Bucket) {
  const about = await bucket.read(description(version));
  if (about === undefined) throw new Error(`There is no complete version ${version}`);
  await bucket.write(pointer, Buffer.from(about), false);
}
