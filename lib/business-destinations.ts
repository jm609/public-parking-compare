import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { normalizeDestinationName, type DestinationMatch } from "./destinations.ts";

type Business = [name: string, address: string, category: string, lat: number, lng: number];
type BusinessIndex = Record<string, Business[]>;
let businessIndex: BusinessIndex | undefined;

export function businessDestinations(query: string): DestinationMatch[] {
  const path = join(process.cwd(), "data", "semas-destinations.json.gz");
  const index = businessIndex ??= JSON.parse(gunzipSync(readFileSync(path)).toString("utf8")) as BusinessIndex;
  const key = normalizeDestinationName(query);
  if (!Object.hasOwn(index, key)) return [];
  return index[key].slice(0, 6).map(([name, address, category, lat, lng]) => ({ name, address, category, coordinates: { lat, lng } }));
}
