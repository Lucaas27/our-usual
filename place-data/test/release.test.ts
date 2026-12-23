import assert from "node:assert/strict";
import { test } from "node:test";
import { md5, type Bucket } from "../src/bucket.ts";
import { build } from "../src/build.ts";
import { currentVersion, pointAt, release } from "../src/release.ts";
import { place } from "./fixtures.ts";

function fakeBucket() {
  const files = new Map<string, Buffer>();
  const written: string[] = [];
  const bucket: Bucket = {
    read: async (key) => files.get(key)?.toString(),
    write: async (key, body) => {
      written.push(key);
      files.set(key, body);
    },
    list: async (prefix) =>
      new Map([...files].filter(([key]) => key.startsWith(prefix)).map(([k, v]) => [k, md5(v)])),
  };
  return { bucket, files, written };
}

const first = build([place()], "r1", new Date("2026-12-23T10:15:00Z"));
const second = build([place(), place({ latitude: 55 })], "r2", new Date("2027-01-23T10:15:00Z"));

test("switches phones over last, and keeps the version before", async () => {
  const { bucket, files, written } = fakeBucket();
  await release(first, bucket);
  await release(second, bucket);
  assert.equal(written.at(-1), "current.json");
  assert.equal((await currentVersion(bucket))?.version, "2027-01-23-1015");
  assert.ok(files.has("versions/2026-12-23-1015/about.json"));

  await pointAt("2026-12-23-1015", bucket);
  assert.equal((await currentVersion(bucket))?.release, "r1");
});

test("leaves phones on the old version when an upload fails", async () => {
  const { bucket } = fakeBucket();
  await release(first, bucket);
  const failing: Bucket = {
    ...bucket,
    write: async () => {
      throw new Error("no signal");
    },
  };
  await assert.rejects(release(second, failing), /no signal/);
  assert.equal((await currentVersion(bucket))?.release, "r1");
});

test("leaves phones on the old version when a file arrives damaged", async () => {
  const { bucket } = fakeBucket();
  await release(first, bucket);
  const damaging: Bucket = {
    ...bucket,
    write: (key, body, compressed) => bucket.write(key, body.subarray(1), compressed),
  };
  await assert.rejects(release(second, damaging), /didn't arrive intact/);
  assert.equal((await currentVersion(bucket))?.release, "r1");
  await assert.rejects(pointAt("2027-01-23-1015", bucket), /no complete version/);
});

test("never writes over a version", async () => {
  const { bucket } = fakeBucket();
  await release(first, bucket);
  await assert.rejects(release(first, bucket), /already exists/);
});
