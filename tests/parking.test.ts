import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/compare/route.ts";
import { compareParking, comparisonFacts, districts, estimateFee, example, parseConditions, type ParkingLot, type Tariff } from "../lib/parking.ts";
import { verifySummary } from "../lib/gemini.ts";
import { parkingLots as lots } from "../lib/snapshot.ts";
import { destinations } from "../lib/destinations.ts";

const tariff: Tariff = { baseMinutes: 30, baseFeeWon: 1000, extraMinutes: 10, extraFeeWon: 300, rounding: "ceil" };

test("validates region, day, clock, and same-day duration", () => {
  assert.deepEqual(parseConditions(example), example);
  for (const patch of [{ district: "광진구" }, { dayType: "weekend" }, { arrivalTime: "25:00" },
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
  assert(comparisonFacts(...nearest.candidates as [typeof nearest.candidates[0], typeof nearest.candidates[0]]).some(fact => fact.evidence[0].field === "distanceM"));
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

test("validates Gemini facts against both server-calculated evidence references", () => {
  const [a, b] = compareParking(example, lots).candidates;
  const facts = comparisonFacts(a, b);
  const expected = facts[0];
  assert.deepEqual(verifySummary({ summary: expected.text, evidence: expected.evidence }, facts), expected);
  assert.equal(verifySummary({ summary: "무료 주차가 가능해요.", evidence: expected.evidence }, facts), null);
  assert.equal(verifySummary({ summary: expected.text, evidence: [{ ...expected.evidence[0], field: "missing" }, expected.evidence[1]] }, facts), null);
  assert.equal(verifySummary({ summary: expected.text, evidence: [expected.evidence[0], expected.evidence[0]] }, facts), null);
});

test("returns public-data comparisons without Gemini and rejects malformed input", async () => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const request = (body: unknown, query = "") => new Request(`http://localhost/api/compare${query}`, { method: "POST", body: JSON.stringify(body) });
  try {
    const response = await POST(request(example));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.candidates.length, 2);
    assert.equal(result.analysis.mode, "unconfigured");
    for (const district of districts.slice(1)) {
      const refreshed = await POST(request({ ...example, district }, "?summary=off"));
      assert.equal(refreshed.status, 200);
      const area = await refreshed.json();
      assert.equal(area.analysis.mode, "not_needed");
      assert(area.options.length >= 2);
      assert(area.options.every((lot: ParkingLot) => lot.address.startsWith(`서울특별시 ${district} `)));
    }
    const noResult = await POST(request({ ...example, durationMinutes: 1 }));
    assert.equal((await noResult.json()).analysis.mode, "not_needed");
    assert.equal((await POST(request({ ...example, arrivalTime: "90:00" }))).status, 400);
    assert.equal((await POST(request({ ...example, parkingIds: ["113-1-000013", "105-1-000005"] }))).status, 400);
  } finally {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
  }
});
