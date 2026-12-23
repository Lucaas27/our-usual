import { mkdir, rm, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { placesBucket } from "./bucket.ts";
import { build } from "./build.ts";
import { latestRelease, ukFoodAndDrink } from "./overture.ts";
import { problems } from "./problems.ts";
import { currentVersion, pointAt, release } from "./release.ts";

const { values: options } = parseArgs({
  options: {
    /** Build and check, and put the files in `out/` instead of the bucket. Needs no token. */
    "dry-run": { type: "boolean", default: false },
    /** Publish even if this Overture release is already live, after a change to this code. */
    again: { type: "boolean", default: false },
    /** Publish even if there are far fewer places than last time. */
    "accept-drop": { type: "boolean", default: false },
    /** Go back to an older version instead of building one. */
    use: { type: "string" },
  },
});

async function main() {
  const bucket = options["dry-run"] ? undefined : await placesBucket();
  if (options.use) {
    if (!bucket) throw new Error("--use changes the bucket, so it can't be a dry run");
    await pointAt(options.use, bucket);
    console.log(`Phones now get version ${options.use}.`);
    return;
  }

  const current = bucket && (await currentVersion(bucket));
  const latest = await latestRelease();
  if (current?.release === latest && !options.again) {
    console.log(`Overture ${latest} is already live as version ${current.version}.`);
    return;
  }

  console.log(`Reading the UK's places from Overture ${latest}`);
  const built = build(await ukFoodAndDrink(latest), latest);
  const sizes = [...built.files.values()].map((file) => file.length);
  const { version, places, squares, kinds } = built.about;
  console.log({
    version,
    places,
    squares,
    kinds,
    megabytes: Number((sizes.reduce((sum, size) => sum + size, 0) / 1024 ** 2).toFixed(1)),
    largestKilobytes: Math.round(sizes.reduce((most, size) => Math.max(most, size), 0) / 1024),
  });

  const found = problems(built, current, options["accept-drop"]);
  if (found.length > 0) throw new Error(`Not published:\n- ${found.join("\n- ")}`);

  if (bucket) {
    await release(built, bucket);
    console.log(`Phones now get version ${version}. Before: ${current?.version ?? "nothing"}.`);
    return;
  }
  const out = new URL("../out/", import.meta.url);
  await rm(out, { recursive: true, force: true });
  await mkdir(out);
  for (const [square, file] of built.files)
    await writeFile(new URL(`${square}.json.gz`, out), file);
  await writeFile(new URL("about.json", out), JSON.stringify(built.about, null, 2));
  console.log("Dry run: the files are in place-data/out.");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
