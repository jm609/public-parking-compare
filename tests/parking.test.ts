import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/compare/route.ts";
import { POST as searchDestinations } from "../app/api/destinations/route.ts";
import { compareParking, currentParkingTime, districts, estimateFee, example, nearbyRadiusM, parseConditions, type ParkingLot, type Tariff } from "../lib/parking.ts";
import { isParkingRequest, parseParkingRequest, requestPreferences } from "../lib/parking-request.ts";
import { parkingLots as lots } from "../lib/snapshot.ts";
import { destinations } from "../lib/destinations.ts";

const tariff: Tariff = { baseMinutes: 30, baseFeeWon: 1000, extraMinutes: 10, extraFeeWon: 300, rounding: "ceil" };

test("validates region, day, clock, and same-day duration", () => {
  assert.deepEqual(parseConditions(example), example);
  for (const patch of [{ district: "광진구" }, { dayType: "weekend" }, { arrivalTime: "25:00" }, { maxFeeWon: -1 }, { maxFeeWon: "6000" },
    { origin: { lat: 127, lng: 37.5 } }, { sort: "distance" }, { parkingIds: ["same", "same"] },
    { arrivalTime: "23:55", durationMinutes: 6 }, { durationMinutes: 0 }, { durationMinutes: "120" }]) {
    assert.equal(parseConditions({ ...example, ...patch }), null);
  }
  assert.equal(parseConditions({ ...example, arrivalTime: "23:55", durationMinutes: 5 })?.durationMinutes, 5);
  assert.equal(parseConditions({ ...example, district: "종로구", dayType: "sunday" })?.dayType, "sunday");
});

test("calculates base and extra fees at exact block boundaries", () => {
  assert.deepEqual([5, 30, 31, 40, 41, 120].map(duration => estimateFee(tariff, duration)), [1000, 1000, 1300, 1300, 1600, 3700]);
  assert.equal(estimateFee({ ...tariff, rounding: "exact" }, 31), null);
  assert.equal(estimateFee({ ...tariff, rounding: "exact" }, 29), null);
  assert.equal(estimateFee(null, 120), null);
  assert.equal(estimateFee({ ...tariff, extraMinutes: 0 }, 120), null);
  assert.equal(estimateFee({ ...tariff, initialFreeMinutes: 10 }, 10), 0);
  assert.equal(estimateFee({ ...tariff, initialFreeMinutes: 10 }, 45), 1300);
  assert.equal(estimateFee({ ...tariff, dailyCapWon: 3000 }, 120), 3000);
});

test("requires the whole stay to fit inside announced hours", () => {
  const lot: ParkingLot = { ...lots[0], hours: { ...lots[0].hours, saturday: [840, 960] } };
  assert.equal(compareParking(example, [lot]).matches, 1);
  assert.equal(compareParking({ ...example, arrivalTime: "13:59" }, [lot]).matches, 0);
  assert.equal(compareParking({ ...example, arrivalTime: "14:01" }, [lot]).matches, 0);
  assert.equal(compareParking(example, [{ ...lot, hours: { ...lot.hours, saturday: null } }]).review.length, 1);
});

test("includes verified holiday-free parking and excludes unknown fees from ranking", () => {
  const lot = lots.find(item => item.id === "113-1-000006")!;
  const result = compareParking({ ...example, dayType: "holiday" }, [lot]);
  assert.equal(result.candidates[0].estimatedFeeWon, 0);
  assert.equal(result.candidates[0].tariff, null);
  assert.equal(compareParking(example, [{ ...lot, tariff: null }]).review.length, 1);
});

test("orders the actual Mapo snapshot by price and stable parking ID", () => {
  assert.equal(new Set(lots.map(lot => lot.id)).size, lots.length);
  assert.equal(lots.filter(lot => lot.district === "마포구").length, 19);
  const result = compareParking(example, lots.slice().reverse());
  assert.equal(result.matches, 19);
  assert.deepEqual(result.candidates.map(lot => [lot.name, lot.estimatedFeeWon]), [["아현시장", 3600], ["망원 노외", 3600]]);
});

test("finds two documented time-parking options in each of the five districts", () => {
  const typicalFees = [3600, 3600, 3120, 9600, 4800];
  for (const [index, district] of districts.entries()) {
    const result = compareParking({ ...example, district }, lots);
    assert.equal(result.candidates.length, 2, district);
    assert.equal(result.candidates[0].estimatedFeeWon, typicalFees[index], district);
    assert(lots.filter(lot => lot.district === district && lot.coordinates).length >= 2, district);
  }
});

test("accounts for the Cheongnyangni market free first ten minutes and holiday closures", () => {
  const conditions = { ...example, district: "동대문구", origin: destinations.동대문구.coordinates, sort: "distance" } as const;
  const nearest = compareParking(conditions, lots);
  assert.equal(nearest.candidates[0].id, "105-1-000005");
  assert.equal(nearest.candidates[0].estimatedFeeWon, 11000);
  assert(nearest.options.every((lot, i) => i === 0 || lot.distanceM! >= nearest.options[i - 1].distanceM!));
  assert(nearest.candidates[0].distanceM! > 300 && nearest.candidates[0].distanceM! < 450);
  assert.equal(compareParking({ ...conditions, dayType: "sunday" }, lots).candidates[0].id, "105-1-000005");
  assert(!compareParking({ ...conditions, dayType: "holiday" }, lots).options.some(lot => lot.name.startsWith("청량리시장")));
  const cheapest = compareParking({ ...conditions, sort: "price" }, lots);
  const pair: [string, string] = [nearest.candidates[0].id, cheapest.candidates[0].id];
  assert.deepEqual(compareParking({ ...conditions, parkingIds: pair }, lots).candidates.map(lot => lot.id), pair);
});

test("retains records without coordinates in price results and reports them in distance results", () => {
  const origin = destinations.마포구.coordinates;
  const price = compareParking({ ...example, origin, sort: "price" }, lots);
  assert(price.options.some(lot => lot.distanceM === null));
  const distance = compareParking({ ...example, origin, sort: "distance" }, lots);
  assert(distance.options.every(lot => lot.distanceM !== null));
  assert(distance.review.some(lot => lot.reason.startsWith("위치 확인 필요")));
});

test("recommends the closest and least expensive open lots within 2km across districts", () => {
  const origin = { lat: 37.57, lng: 126.98 };
  const conditions = { ...example, origin, nearby: true } as const;
  const lot = (id: string, lat: number, fee: number): ParkingLot => ({
    ...lots[0], id, district: id === "nearest" ? "종로구" : "중구", coordinates: { ...origin, lat },
    closedDays: [], freeDays: [], hours: { ...lots[0].hours, saturday: [0, 1440] },
    tariff: { ...tariff, baseMinutes: 120, baseFeeWon: fee },
  });
  const nearest = lot("nearest", 37.571, 4000);
  const runnerUp = lot("second", 37.573, 3000);
  const cheapest = lot("cheapest", 37.58, 1000);
  const result = compareParking(conditions, [cheapest, runnerUp, nearest, lot("far", 37.59, 100), {
    ...lot("closed", 37.572, 0), closedDays: ["saturday"],
  }, { ...lot("unknown", 37.572, 0), coordinates: null }]);
  assert.deepEqual(result.options.map(item => item.id), ["nearest", "second", "cheapest"]);
  assert(result.options.every(item => item.distanceM !== null && item.distanceM <= nearbyRadiusM));
  assert.deepEqual(result.candidates.map(item => item.id), ["nearest", "cheapest"]);
  assert.equal(result.cheapestId, cheapest.id);
  const budget = compareParking({ ...conditions, sort: "price", maxFeeWon: 3000 }, [nearest, runnerUp, cheapest]);
  assert.deepEqual(budget.candidates.map(item => item.id), ["cheapest", "second"]);
  assert.deepEqual(budget.options.map(item => item.estimatedFeeWon), [1000, 3000]);
  assert.equal(budget.closestId, runnerUp.id);
  assert.equal(compareParking({ ...conditions, maxFeeWon: 0 }, [nearest, cheapest]).matches, 0);
  assert.deepEqual(compareParking(conditions, [runnerUp, { ...nearest, tariff: cheapest.tariff }]).candidates.map(item => item.id), ["nearest", "second"]);
  assert.equal(compareParking(conditions, [lot("far", 37.59, 100)]).matches, 0);
  assert.deepEqual(parseConditions(conditions), conditions);
  assert.equal(parseConditions({ ...example, nearby: true }), null);
});

test("uses the current Seoul day and keeps the default stay within that day", () => {
  assert.deepEqual(currentParkingTime(new Date("2026-11-28T14:57:00Z")), {
    dayType: "saturday", arrivalTime: "23:55", durationMinutes: 5,
  });
  assert.deepEqual(currentParkingTime(new Date("2026-11-28T15:02:00Z")), {
    dayType: "sunday", arrivalTime: "00:00", durationMinutes: 60,
  });
});

test("search returns selectable Seoul destinations and handles unavailable search", async t => {
  const address = {
    geometry: { type: "Point", coordinates: [126.9784, 37.5668] },
    properties: { state: "서울특별시", city: "중구", district: "명동", street: "세종대로", housenumber: "110" },
  };
  const metro = { ...address, properties: { ...address.properties, name: "시청", osm_key: "railway", osm_value: "station" } };
  const upstream = t.mock.method(globalThis, "fetch", async (_url: RequestInfo | URL) => Response.json({ features: [
    address, address, metro, { ...address, geometry: { type: "Point", coordinates: [37.57, 126.98] } },
    { ...address, properties: { ...address.properties, state: "경기도", city: "고양시" } },
  ] }));
  const request = (query: string) => new Request("http://localhost/api/destinations", { method: "POST", body: JSON.stringify({ query }) });

  assert.equal((await searchDestinations(request("  "))).status, 400);
  assert.equal(upstream.mock.callCount(), 0);
  const response = await searchDestinations(request(" 세종대로   110 "));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).matches, [
    { name: "세종대로 110", address: "서울특별시 중구 명동 세종대로 110", coordinates: { lat: 37.5668, lng: 126.9784 } },
    { name: "시청", address: "서울특별시 중구 명동 세종대로 110", category: "역", coordinates: { lat: 37.5668, lng: 126.9784 } },
  ]);
  const [url] = upstream.mock.calls[0].arguments;
  assert(url instanceof URL);
  assert.equal(url.searchParams.get("q"), "세종대로 110");

  upstream.mock.mockImplementationOnce(async () => Response.json({ features: [] }));
  const empty = await searchDestinations(request("없는 장소"));
  assert.deepEqual(await empty.json(), { matches: [] });
  upstream.mock.mockImplementationOnce(async () => new Response(null, { status: 429 }));
  assert.equal((await searchDestinations(request("서울역"))).status, 503);
});

test("uses the registered business location when Photon only finds a same-name result elsewhere", async t => {
  const upstream = t.mock.method(globalThis, "fetch", async () => Response.json({ features: [{
    geometry: { type: "Point", coordinates: [127.0175844, 37.5661591] },
    properties: { name: "애정마라샹궈", city: "서울특별시", district: "신당동, 1층", street: "퇴계로80길", osm_key: "amenity", osm_value: "restaurant" },
  }] }));
  const request = () => new Request("http://localhost/api/destinations", { method: "POST", body: JSON.stringify({ query: "애정 마라샹궈" }) });
  const response = await searchDestinations(request());
  assert.equal(response.status, 200);
  const { matches } = await response.json();
  assert.equal(matches[0].address, "서울특별시 성북구 동소문로20나길 11");
  assert.equal(matches[0].coordinates.lat, 37.592179);
  assert(!matches.some((place: { address: string }) => place.address.includes("신당동")));

  upstream.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  const offline = await searchDestinations(request());
  assert.equal(offline.status, 200);
  assert.deepEqual((await offline.json()).matches, matches);
});

test("detects parking requests and validates the Gemini fields before using them", () => {
  assert(isParkingRequest("토요일 저녁 6시에 애정마라샹궈에 가요. 두 시간 주차할 건데 6천 원 이내에서 가장 가까운 곳을 찾아줘."));
  assert(isParkingRequest("경복궁 2시간"));
  for (const direct of ["애정마라샹궈", "세종대로 110", "종묘 공영주차장", "24시 카페"]) assert(!isParkingRequest(direct));

  const parsed = { destinationQuery: "애정마라샹궈", dayType: "saturday", arrivalTime: "18:00", durationMinutes: 120,
    maxFeeWon: 6000, sort: "distance", hasUnsupportedCondition: false } as const;
  assert.deepEqual(parseParkingRequest(parsed), parsed);
  for (const patch of [{ arrivalTime: "25:00" }, { durationMinutes: 0 }, { maxFeeWon: "6000" },
    { sort: "fastest" }, { destinationQuery: "  " }, { hasUnsupportedCondition: null }]) assert.equal(parseParkingRequest({ ...parsed, ...patch }), null);
  assert.deepEqual(requestPreferences({ ...parsed, arrivalTime: "23:55", durationMinutes: null, maxFeeWon: 0 }), {
    dayType: "saturday", arrivalTime: "23:55", durationMinutes: 5, maxFeeWon: 0, sort: "distance",
  });
});

test("returns public-data comparisons without Gemini and rejects malformed input", async () => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const request = (body: unknown) => new Request("http://localhost/api/compare", { method: "POST", body: JSON.stringify(body) });
  try {
    const response = await POST(request(example));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.candidates.length, 2);
    for (const district of districts.slice(1)) {
      const refreshed = await POST(request({ ...example, district }));
      assert.equal(refreshed.status, 200);
      const area = await refreshed.json();
      assert(area.options.length >= 2);
      assert(area.options.every((lot: ParkingLot) => lot.address.startsWith(`서울특별시 ${district} `)));
    }
    const noResult = await POST(request({ ...example, maxFeeWon: 0 }));
    assert.equal((await noResult.json()).matches, 0);
    const noGemini = await searchDestinations(new Request("http://localhost/api/destinations", {
      method: "POST", body: JSON.stringify({ query: "경복궁에 두 시간 주차할 곳을 찾아줘" }),
    }));
    assert.equal(noGemini.status, 503);
    assert.match((await noGemini.json()).message, /장소명으로 검색/);
    assert.equal((await POST(request({ ...example, arrivalTime: "90:00" }))).status, 400);
    assert.equal((await POST(request({ ...example, parkingIds: ["113-1-000013", "105-1-000005"] }))).status, 400);
  } finally {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
  }
});
