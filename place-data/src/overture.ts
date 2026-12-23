import { DuckDBInstance } from "@duckdb/node-api";
import type { OverturePlace } from "./place.ts";
import { uk } from "./uk.ts";

/** The name of Overture's newest release, like 2026-12-16.0. */
export async function latestRelease() {
  const response = await fetch("https://stac.overturemaps.org/catalog.json");
  if (!response.ok) throw new Error(`Overture's catalogue answered ${response.status}`);
  const { latest } = (await response.json()) as { latest?: unknown };
  // It goes into an SQL string below, so nothing but a release name may pass.
  if (typeof latest !== "string" || !/^\d{4}-\d\d-\d\d\.\d+$/.test(latest)) {
    throw new Error("Overture's catalogue doesn't name its latest release");
  }
  return latest;
}

/** Reads only the UK's part of the release. It is public, so there is no key. */
export async function ukFoodAndDrink(release: string): Promise<OverturePlace[]> {
  const database = await DuckDBInstance.create();
  const connection = await database.connect();
  await connection.run("INSTALL httpfs; LOAD httpfs; SET s3_region = 'us-west-2';");
  const reader = await connection.runAndReadAll(`
    SELECT
      id,
      names.primary AS name,
      taxonomy.hierarchy AS categories,
      addresses[1].freeform AS street,
      addresses[1].locality AS town,
      addresses[1].postcode AS postcode,
      bbox.xmin AS longitude,
      bbox.ymin AS latitude,
      confidence
    FROM read_parquet('s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*')
    WHERE bbox.xmin BETWEEN ${uk.west} AND ${uk.east}
      AND bbox.ymin BETWEEN ${uk.south} AND ${uk.north}
      AND addresses[1].country = 'GB'
      AND taxonomy.hierarchy[1] = 'food_and_drink'
      AND operating_status IS DISTINCT FROM 'permanently_closed'
      AND confidence >= 0.5
      AND trim(names.primary) <> ''
    ORDER BY id`);
  return reader.getRowObjectsJson() as OverturePlace[];
}
