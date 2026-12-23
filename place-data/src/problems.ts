import { squaresAround } from "../../app/src/squares.ts";
import type { Build, Version } from "./build.ts";
import { kinds } from "./place.ts";
import { towns, uk } from "./uk.ts";

const megabyte = 1024 * 1024;

/** Everything that makes a build unsafe to publish. Empty means it can go out. */
export function problems({ about, rows, files }: Build, current?: Version, acceptDrop = false) {
  const found: string[] = [];
  const all = [...rows.values()].flat();

  if (about.places < 300_000) found.push(`Only ${about.places} places. Expected about 390,000.`);
  if (new Set(all.map(([id]) => id)).size !== all.length) found.push("Some places appear twice.");

  const outside = all.filter(
    ([, , , , longitude, latitude]) =>
      !(longitude >= uk.west && longitude <= uk.east) ||
      !(latitude >= uk.south && latitude <= uk.north),
  );
  if (outside.length > 0) found.push(`${outside.length} places are outside the UK.`);

  const unnamed = all.filter(([id, name]) => !id || !name).length;
  if (unnamed > 0) found.push(`${unnamed} places have no name or ID.`);

  const bare = all.filter(([, , , address]) => !address).length;
  if (bare > all.length * 0.05) found.push(`${bare} places have no address.`);

  for (const [town, position] of Object.entries(towns)) {
    const near = squaresAround(position).flatMap((square) => rows.get(square) ?? []).length;
    if (near < 20) found.push(`Only ${near} places in and around ${town}.`);
  }

  const sizes = [...files.values()].map((file) => file.length);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const largest = sizes.reduce((most, size) => Math.max(most, size), 0);
  if (total > 60 * megabyte) found.push(`${Math.round(total / megabyte)} MB in all is too much.`);
  if (largest > megabyte) found.push("The largest square is over 1 MB, too slow on poor signal.");

  for (const kind of kinds) {
    if (!about.kinds[kind]) found.push(`No places of the kind "${kind}".`);
  }

  if (current && !acceptDrop) {
    if (about.places < current.places * 0.9) {
      found.push(`Places fell from ${current.places} to ${about.places}.`);
    }
    if (about.squares < current.squares * 0.9) {
      found.push(`Squares fell from ${current.squares} to ${about.squares}.`);
    }
    // Overture sometimes renames its categories, which would quietly empty one of our kinds.
    for (const [kind, before] of Object.entries(current.kinds)) {
      const after = about.kinds[kind] ?? 0;
      if (after < before * 0.7) found.push(`"${kind}" fell from ${before} to ${after}.`);
    }
  }
  return found;
}
