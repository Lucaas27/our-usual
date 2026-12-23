import { gzipSync } from "node:zlib";
import { squareAt, type PlaceRow, type SquareFile } from "../../app/src/squares.ts";
import { credits } from "./credits.ts";
import { toRow, type OverturePlace } from "./place.ts";

/** Describes one version. The pointer to the current version is a copy of its description. */
export type Version = {
  /** When it was built, like 2026-12-23-1015. */
  version: string;
  /** The Overture release it came from. */
  release: string;
  places: number;
  squares: number;
  kinds: Record<string, number>;
  credits: typeof credits;
};

export type Build = {
  about: Version;
  rows: Map<string, PlaceRow[]>;
  files: Map<string, Buffer>;
};

export const versionName = (now: Date) =>
  now.toISOString().slice(0, 16).replace("T", "-").replace(":", "");

export function build(found: OverturePlace[], release: string, now = new Date()): Build {
  const rows = new Map<string, PlaceRow[]>();
  const kinds: Record<string, number> = {};
  for (const place of found) {
    const row = toRow(place);
    // The rounded position decides the square, because it's the only one the phone sees.
    const square = squareAt({ longitude: row[4], latitude: row[5] });
    const others = rows.get(square);
    if (others) others.push(row);
    else rows.set(square, [row]);
    kinds[row[2]] = (kinds[row[2]] ?? 0) + 1;
  }
  const files = new Map<string, Buffer>();
  for (const [square, places] of rows) {
    files.set(square, gzipSync(JSON.stringify({ places } satisfies SquareFile), { level: 9 }));
  }
  const about = {
    version: versionName(now),
    release,
    places: found.length,
    squares: files.size,
    kinds,
    credits,
  };
  return { about, rows, files };
}
