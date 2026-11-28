import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/compare/route.ts";
import { compareParking, comparisonFacts, estimateFee, example, parseConditions, type ParkingLot, type Tariff } from "../lib/parking.ts";
import { verifySummary } from "../lib/gemini.ts";
import { parkingLots as lots } from "../lib/snapshot.ts";

const tariff: Tariff = { baseMinutes: 30, baseFeeWon: 1000, extraMinutes: 10, extraFeeWon: 300, rounding: "ceil" };

test("validates region, day, clock, and same-day duration", () => {
  assert.deepEqual(parseConditions(example), example);
  for (const patch of [{ district: "종로구" }, { dayType: "sunday" }, { arrivalTime: "25:00" },
    { arrivalTime: "23:55", durationMinutes: 6 }, { durationMinutes: 0 }, { durationMinutes: "120" }]) {
    assert.equal(parseConditions({ ...example, ...patch }), null);
  }
  assert.equal(parseConditions({ ...example, arrivalTime: "23:55", durationMinutes: 5 })?.durationMinutes, 5);
});

test("calculates base and extra fees at exact block boundaries", () => {
  assert.deepEqual([5, 30, 31, 40, 41, 120].map(duration => estimateFee(tariff, duration)), [1000, 1000, 1300, 1300, 1600, 3700]);
  assert.equal(estimateFee({ ...tariff, rounding: "exact" }, 31), null);
  assert.equal(estimateFee({ ...tariff, rounding: "exact" }, 29), null);
  assert.equal(estimateFee(null, 120), null);
  assert.equal(estimateFee({ ...tariff, extraMinutes: 0 }, 120), null);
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
  assert.equal(new Set(lots.map(lot => lot.id)).size, 19);
  assert(lots.every(lot => lot.district === "마포구"));
  const result = compareParking(example, lots.slice().reverse());
  assert.equal(result.matches, 19);
  assert.deepEqual(result.candidates.map(lot => [lot.name, lot.estimatedFeeWon]), [["아현시장", 3600], ["망원 노외", 3600]]);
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
  const request = (body: unknown) => new Request("http://localhost/api/compare", { method: "POST", body: JSON.stringify(body) });
  try {
    const response = await POST(request(example));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.candidates.length, 2);
    assert.equal(result.analysis.mode, "unconfigured");
    const noResult = await POST(request({ ...example, durationMinutes: 1 }));
    assert.equal((await noResult.json()).analysis.mode, "not_needed");
    assert.equal((await POST(request({ ...example, arrivalTime: "90:00" }))).status, 400);
  } finally {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
  }
});
