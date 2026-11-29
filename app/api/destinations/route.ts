import { businessDestinations } from "../../../lib/business-destinations.ts";
import { destinationQueryLimit, normalizeDestinationName, type DestinationMatch } from "../../../lib/destinations.ts";
import { interpretParkingRequest } from "../../../lib/gemini.ts";
import { readCoordinates } from "../../../lib/parking.ts";
import { isParkingRequest, parkingRequestLimit, type ParkingRequest } from "../../../lib/parking-request.ts";

const bounds = { west: 126.76, south: 37.41, east: 127.19, north: 37.71 };
const seoul = "서울특별시";
const categories: Record<string, string> = {
  "railway:station": "역",
  "tourism:attraction": "명소",
  "amenity:bicycle_rental": "자전거 대여소",
  "amenity:townhall": "관공서",
  "amenity:library": "도서관",
};
const publicPlaceTags = new Set([
  "railway:station", "railway:halt", "public_transport:station", "tourism:attraction", "tourism:museum", "leisure:park",
  "amenity:townhall", "amenity:library", "amenity:school", "amenity:university", "amenity:hospital",
]);

function label(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function readMatches(data: unknown) {
  const features = (data as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) throw new Error("Invalid Photon response");
  const matches = new Map<string, { place: DestinationMatch; publicPlace: boolean }>();
  for (const entry of features as unknown[]) {
    const { geometry, properties } = (entry as {
      geometry?: { type?: unknown; coordinates?: unknown };
      properties?: Record<string, unknown>;
    } | null) ?? {};
    if (geometry?.type !== "Point" || !Array.isArray(geometry.coordinates) || !properties) continue;
    if (properties.city !== seoul && properties.state !== seoul) continue;
    const [lng, lat] = geometry.coordinates;
    const coordinates = readCoordinates({ lat, lng });
    if (!coordinates || coordinates.lat < bounds.south || coordinates.lat > bounds.north
      || coordinates.lng < bounds.west || coordinates.lng > bounds.east) continue;

    const street = label(properties.street);
    const roadAddress = street ? [street, label(properties.housenumber)].filter(Boolean).join(" ") : "";
    const name = label(properties.name) || roadAddress || label(properties.locality);
    if (!name) continue;
    const address = [...new Set([seoul, label(properties.city), label(properties.district), roadAddress || label(properties.locality)])].filter(Boolean).join(" ");
    const osmKey = label(properties.osm_key);
    const tag = `${osmKey}:${label(properties.osm_value)}`;
    const category = categories[tag];
    const id = JSON.stringify([name, address, category]);
    if (!matches.has(id)) matches.set(id, {
      place: { name, address, category, coordinates },
      publicPlace: osmKey === "historic" || publicPlaceTags.has(tag),
    });
  }
  return [...matches.values()];
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const text = label((body as { query?: unknown } | null)?.query).replace(/\s+/g, " ");
  const natural = isParkingRequest(text);
  const limit = natural ? parkingRequestLimit : destinationQueryLimit;
  if (text.length < 2 || text.length > limit) {
    return Response.json({ message: `장소명이나 주차 요청을 2~${limit}자로 입력해 주세요.` }, { status: 400 });
  }

  let parkingRequest: ParkingRequest | null = null;
  if (natural) {
    const key = process.env.GEMINI_API_KEY?.trim();
    try {
      if (key) parkingRequest = await interpretParkingRequest(key, text);
    } catch {
      // Regular destination search remains available through the same form.
    }
    if (!parkingRequest) {
      return Response.json({ message: "문장으로 입력한 조건을 해석하지 못했어요. 장소명으로 검색한 뒤 시간과 예산을 설정할 수 있어요." }, { status: 503 });
    }
    if (!parkingRequest.destinationQuery) {
      return Response.json({ message: "어디에 갈지 장소명이나 도로명 주소를 문장에 넣어 주세요." }, { status: 422 });
    }
  }

  const query = parkingRequest?.destinationQuery ?? text;
  const reply = (matches: DestinationMatch[]) => Response.json(parkingRequest ? { matches, parkingRequest } : { matches });
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("bbox", [bounds.west, bounds.south, bounds.east, bounds.north].join(","));
  url.searchParams.set("limit", "10");
  const businesses = businessDestinations(query);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!response.ok) throw new Error("Photon search failed");
    const places = readMatches(await response.json());
    if (businesses.length === 0) return reply(places.slice(0, 6).map(({ place }) => place));

    const key = normalizeDestinationName(query);
    const landmarks = places.filter(({ place, publicPlace }) => publicPlace && normalizeDestinationName(place.name) === key);
    return reply([...landmarks.slice(0, 2).map(({ place }) => place), ...businesses].slice(0, 6));
  } catch {
    if (businesses.length > 0) return reply(businesses);
    return Response.json({ message: "장소 검색에 연결하지 못했어요. 다시 시도하거나 지도에서 직접 지정해 주세요." }, { status: 503 });
  }
}
