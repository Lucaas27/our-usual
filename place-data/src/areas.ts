import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  bitmapBytes,
  headerBytes,
  recordBytes,
  sectorName,
  unitAt,
} from "../../app/src/postcode-pack.ts";
import { plainCounty, type Town } from "./towns.ts";

// Makes the postcodes and smaller areas that come with the app, for finding a part of the map. Run by
// hand, about once a year. See "Postcodes and smaller areas" in docs/place-data.md.

/** The name, what it is part of, latitude and longitude. */
export type SmallArea = [name: string, within: string, latitude: number, longitude: number];
/** The first half of a postcode, and the middle of its postcodes. */
export type District = [code: string, latitude: number, longitude: number];
type Point = { latitude: number; longitude: number };

const round = (value: number) => Number(value.toFixed(3));

/** Northern Ireland's need a licence of their own, and the islands aren't in the UK. */
const leftOut = /^(BT|GY|JE|IM)\d/;

/** Each postcode once, by sector and then by its last two letters. */
export function sectorsFrom(rows: string) {
  const sectors = new Map<string, Map<number, Point>>();
  for (const line of rows.split("\n")) {
    const row = line.split("\t");
    const [district = "", rest = ""] = (row[1] ?? "").split(" ");
    if (!rest || leftOut.test(district)) continue;
    const unit = unitAt(rest.slice(1));
    const point = { latitude: Number(row[9]), longitude: Number(row[10]) };
    if (unit < 0 || !point.latitude) throw new Error(`Can't read ${row[1]}`);
    const name = sectorName(district, rest.slice(0, 1));
    const sector = sectors.get(name) ?? new Map<number, Point>();
    sector.set(unit, point);
    sectors.set(name, sector);
  }
  return sectors;
}

export function pack(sectors: ReturnType<typeof sectorsFrom>) {
  // The same order as comparing text with < in the app.
  const names = [...sectors.keys()].sort((a, b) => (a < b ? -1 : 1));
  const units = [...sectors.values()].reduce((sum, sector) => sum + sector.size, 0);
  const start = headerBytes + names.length * recordBytes;
  const bytes = new Uint8Array(start + names.length * bitmapBytes + units * 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, names.length);
  let block = start;
  names.forEach((name, index) => {
    const sector = [...sectors.get(name)!].sort(([a], [b]) => a - b);
    const longitudes = sector.map(([, { longitude }]) => longitude);
    const latitudes = sector.map(([, { latitude }]) => latitude);
    const [west, south] = [Math.min(...longitudes), Math.min(...latitudes)];
    const [width, height] = [Math.max(...longitudes) - west, Math.max(...latitudes) - south];
    const at = headerBytes + index * recordBytes;
    bytes.set(new TextEncoder().encode(name), at);
    view.setUint32(at + 5, block);
    [west, south, width, height].forEach((value, place) =>
      view.setFloat32(at + 9 + place * 4, value),
    );
    const share = (value: number, of: number) => (of > 0 ? Math.round((value / of) * 255) : 0);
    sector.forEach(([unit, { longitude, latitude }], order) => {
      bytes[block + (unit >> 3)]! |= 1 << (unit & 7);
      const point = block + bitmapBytes + order * 2;
      bytes[point] = share(longitude - west, width);
      bytes[point + 1] = share(latitude - south, height);
    });
    block += bitmapBytes + sector.length * 2;
  });
  return bytes;
}

const middleOf = (points: Point[]) => {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return [
    round(mean(points.map(({ latitude }) => latitude))),
    round(mean(points.map(({ longitude }) => longitude))),
  ] as const;
};

/** `halves` has only the first half of each postcode, which is all Northern Ireland gives away. */
export function districtsFrom(sectors: ReturnType<typeof sectorsFrom>, halves: string): District[] {
  const districts = new Map<string, Point[]>();
  const add = (code: string, points: Iterable<Point>) =>
    districts.set(code, [...(districts.get(code) ?? []), ...points]);
  for (const [name, sector] of sectors) add(name.slice(0, 4).trim(), sector.values());
  for (const line of halves.split("\n")) {
    const row = line.split("\t");
    if (!row[1]?.startsWith("BT")) continue;
    add(row[1], [{ latitude: Number(row[9]), longitude: Number(row[10]) }]);
  }
  return [...districts]
    .map(([code, points]): District => [code, ...middleOf(points)])
    .sort(([a], [b]) => a.localeCompare(b, "en-GB", { numeric: true }));
}

/** One line of a CSV file, where a field with a comma in it has quotes around it. */
const fields = (line: string) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, plain]) =>
    (quoted?.replaceAll('""', '"') ?? plain ?? "").trim(),
  );

/** Hamlets are left out: they rarely have anywhere to eat, and there are thousands. */
const areaKinds = new Set(["City", "Town", "Suburban Area", "Village"]);

const kilometres = (a: Point, b: Point) =>
  Math.hypot(
    (a.latitude - b.latitude) * 111,
    (a.longitude - b.longitude) * 111 * Math.cos((a.latitude * Math.PI) / 180),
  );

/** Those that aren't in the list of towns already. */
export function smallAreasFrom(lines: Iterable<string>, towns: Town[]): SmallArea[] {
  const known = new Map<string, Point[]>();
  const isNew = (name: string, point: Point, near: number) => {
    // "Chorlton-cum-Hardy" is "Chorlton cum Hardy" in the other list.
    const key = name.toLowerCase().replaceAll("-", " ");
    const same = known.get(key) ?? [];
    if (same.some((other) => kilometres(point, other) < near)) return false;
    known.set(key, [...same, point]);
    return true;
  };
  for (const [name, , latitude, longitude] of towns) isNew(name, { latitude, longitude }, 0);
  const areas: SmallArea[] = [];
  for (const line of lines) {
    if (!line.includes(",populatedPlace,")) continue;
    const row = fields(line);
    const [, , name = "", , otherName = "", , , kind = "", x, y] = row;
    if (!areaKinds.has(kind)) continue;
    const point = fromGrid(Number(x), Number(y));
    const within = row[18] || row[21] || row[24] || "";
    // Places in Wales may have a name in each language.
    for (const one of new Set([name, otherName].filter(Boolean))) {
      if (!isNew(one, point, 4)) continue;
      const plain = plainCounty(within);
      areas.push([one, plain === one ? "" : plain, round(point.latitude), round(point.longitude)]);
    }
  }
  return areas.sort((a, b) => a[0].localeCompare(b[0], "en-GB") || a[2] - b[2]);
}

/**
 * From Ordnance Survey's grid to latitude and longitude, to about 5 metres. The sums are in "A guide
 * to coordinate systems in Great Britain", annexes B and C.
 */
export function fromGrid(east: number, north: number): Point {
  const { sin, cos, tan, sqrt, atan2, PI } = Math;
  const [a, b, scale] = [6377563.396, 6356256.909, 0.9996012717];
  const [lat0, lon0, east0, north0] = [(49 * PI) / 180, (-2 * PI) / 180, 400_000, -100_000];
  const e2 = 1 - (b * b) / (a * a);
  const n = (a - b) / (a + b);
  const arc = (lat: number) => {
    const [less, more] = [lat - lat0, lat + lat0];
    return (
      b *
      scale *
      ((1 + n + 1.25 * n ** 2 + 1.25 * n ** 3) * less -
        (3 * n + 3 * n ** 2 + 2.625 * n ** 3) * sin(less) * cos(more) +
        (1.875 * n ** 2 + 1.875 * n ** 3) * sin(2 * less) * cos(2 * more) -
        (35 / 24) * n ** 3 * sin(3 * less) * cos(3 * more))
    );
  };
  let lat = lat0;
  let left = north - north0;
  while (Math.abs(left) > 0.00001) {
    lat += left / (a * scale);
    left = north - north0 - arc(lat);
  }
  const nu = (a * scale) / sqrt(1 - e2 * sin(lat) ** 2);
  const rho = (a * scale * (1 - e2)) / (1 - e2 * sin(lat) ** 2) ** 1.5;
  const eta2 = nu / rho - 1;
  const [t, sec, d] = [tan(lat), 1 / cos(lat), east - east0];
  const oldLat =
    lat -
    (t / (2 * rho * nu)) * d ** 2 +
    (t / (24 * rho * nu ** 3)) * (5 + 3 * t ** 2 + eta2 - 9 * t ** 2 * eta2) * d ** 4 -
    (t / (720 * rho * nu ** 5)) * (61 + 90 * t ** 2 + 45 * t ** 4) * d ** 6;
  const oldLon =
    lon0 +
    (sec / nu) * d -
    (sec / (6 * nu ** 3)) * (nu / rho + 2 * t ** 2) * d ** 3 +
    (sec / (120 * nu ** 5)) * (5 + 28 * t ** 2 + 24 * t ** 4) * d ** 5;

  // The old map of the world is about 100 metres from the one that phones use.
  const oldNu = a / sqrt(1 - e2 * sin(oldLat) ** 2);
  const x = oldNu * cos(oldLat) * cos(oldLon);
  const y = oldNu * cos(oldLat) * sin(oldLon);
  const z = (1 - e2) * oldNu * sin(oldLat);
  const seconds = PI / 180 / 3600;
  const [rx, ry, rz] = [0.1502 * seconds, 0.247 * seconds, 0.8421 * seconds];
  const grow = 1 - 20.4894e-6;
  const newX = 446.448 + grow * x - rz * y + ry * z;
  const newY = -125.157 + rz * x + grow * y - rx * z;
  const newZ = 542.06 - ry * x + rx * y + grow * z;
  const [wideA, wideB] = [6378137, 6356752.3141];
  const wideE2 = 1 - (wideB * wideB) / (wideA * wideA);
  const p = sqrt(newX ** 2 + newY ** 2);
  let newLat = atan2(newZ, p * (1 - wideE2));
  for (let turn = 0; turn < 6; turn += 1) {
    const wideNu = wideA / sqrt(1 - wideE2 * sin(newLat) ** 2);
    newLat = atan2(newZ + wideE2 * wideNu * sin(newLat), p);
  }
  return { latitude: (newLat * 180) / PI, longitude: (atan2(newY, newX) * 180) / PI };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [full, halves, names] = process.argv.slice(2);
  if (!full || !halves || !names) {
    throw new Error("Say where GB_full.txt, GB.txt and OS Open Names' Data folder are");
  }
  const app = (path: string) => new URL(`../../app/${path}`, import.meta.url);
  const save = (path: string, rows: unknown[][]) =>
    writeFileSync(app(path), `[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`);
  function* lines(folder: string) {
    for (const file of readdirSync(folder)) {
      yield* readFileSync(join(folder, file), "utf8").split("\n");
    }
  }
  const towns = JSON.parse(readFileSync(app("src/towns.json"), "utf8")) as Town[];
  const areas = smallAreasFrom(lines(names), towns);
  const sectors = sectorsFrom(readFileSync(full, "utf8"));
  const districts = districtsFrom(sectors, readFileSync(halves, "utf8"));
  const bytes = pack(sectors);
  if (areas.length < 15_000 || districts.length < 2800 || bytes.length < 3_500_000) {
    throw new Error("That can't be right");
  }
  save("src/small-areas.json", areas);
  save("src/postcode-districts.json", districts);
  writeFileSync(app("assets/postcodes.bin"), bytes);
  console.log(`${areas.length} areas, ${districts.length} districts, ${bytes.length} bytes`);
}
