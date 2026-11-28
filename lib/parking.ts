export const dayLabels = { weekday: "평일", saturday: "토요일", holiday: "공휴일" };
export type DayType = keyof typeof dayLabels;
export type Hours = [opens: number, closes: number];

export type Conditions = {
  district: "마포구";
  dayType: DayType;
  arrivalTime: string;
  durationMinutes: number;
};

export const example: Conditions = {
  district: "마포구",
  dayType: "saturday",
  arrivalTime: "14:00",
  durationMinutes: 120,
};

export type Tariff = {
  baseMinutes: number;
  baseFeeWon: number;
  extraMinutes: number;
  extraFeeWon: number;
  rounding: "ceil" | "exact";
};

export type ParkingLot = {
  id: string;
  name: string;
  address: string;
  district: string;
  kind: string;
  hours: Record<DayType, Hours | null>;
  freeDays: DayType[];
  tariff: Tariff | null;
  spaces: number | null;
  referenceDate: string;
  notes: string[];
};

export type Candidate = Pick<ParkingLot, "id" | "name" | "address" | "kind" | "spaces" | "referenceDate" | "notes"> & {
  hours: Hours;
  estimatedFeeWon: number;
  tariff: Tariff | null;
};

export type EvidenceField = "estimatedFeeWon" | "hours" | "spaces";
export type Evidence = { parkingId: string; field: EvidenceField };
export type Fact = { text: string; evidence: Evidence[] };
export type Analysis = { mode: "gemini"; fact: Fact } | { mode: "unconfigured" | "unavailable" | "not_needed" };
export type Comparison = ReturnType<typeof compareParking> & { conditions: Conditions; analysis: Analysis };

function minutes(clock: string) {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
}

export function formatTime(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

export function isDayType(value: unknown): value is DayType {
  return value === "weekday" || value === "saturday" || value === "holiday";
}

export function parseConditions(input: unknown): Conditions | null {
  if (!input || typeof input !== "object") return null;
  const { district, dayType, arrivalTime, durationMinutes } = input as Record<string, unknown>;
  if (district !== "마포구" || !isDayType(dayType)) return null;
  if (typeof arrivalTime !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime)) return null;
  if (typeof durationMinutes !== "number" || !Number.isInteger(durationMinutes) || durationMinutes < 1 || minutes(arrivalTime) + durationMinutes > 1440) return null;
  return { district, dayType, arrivalTime, durationMinutes };
}

export function estimateFee(tariff: Tariff | null, duration: number) {
  if (!tariff || !Number.isInteger(duration) || duration < 1) return null;
  const { baseMinutes, baseFeeWon, extraMinutes, extraFeeWon, rounding } = tariff;
  if (baseMinutes <= 0 || baseFeeWon < 0 || extraMinutes <= 0 || extraFeeWon < 0) return null;
  const extra = Math.max(0, duration - baseMinutes);
  if (rounding === "exact" && (duration < baseMinutes || extra % extraMinutes !== 0)) return null;
  return baseFeeWon + Math.ceil(extra / extraMinutes) * extraFeeWon;
}

export function compareParking(conditions: Conditions, lots: readonly ParkingLot[]) {
  const start = minutes(conditions.arrivalTime);
  const end = start + conditions.durationMinutes;
  const candidates: Candidate[] = [];
  const review: { id: string; name: string; reason: string }[] = [];

  for (const lot of lots) {
    if (lot.district !== conditions.district) continue;
    const hours = lot.hours[conditions.dayType];
    if (!hours || hours[1] <= hours[0]) {
      review.push({ id: lot.id, name: lot.name, reason: "운영시간 확인 필요" });
      continue;
    }
    if (start < hours[0] || end > hours[1]) continue;

    const free = lot.freeDays.includes(conditions.dayType);
    const fee = free ? 0 : estimateFee(lot.tariff, conditions.durationMinutes);
    if (fee === null) {
      review.push({ id: lot.id, name: lot.name, reason: "선택한 이용 시간의 요금 확인 필요" });
      continue;
    }

    const { id, name, address, kind, spaces, referenceDate, notes } = lot;
    candidates.push({ id, name, address, kind, spaces, referenceDate, notes, hours, estimatedFeeWon: fee, tariff: free ? null : lot.tariff });
  }

  candidates.sort((a, b) => a.estimatedFeeWon - b.estimatedFeeWon || a.id.localeCompare(b.id));
  return { candidates: candidates.slice(0, 2), matches: candidates.length, review };
}

export function comparisonFacts(a: Candidate, b: Candidate): Fact[] {
  const fact = (field: EvidenceField, text: string): Fact => ({ text, evidence: [a, b].map(({ id }) => ({ parkingId: id, field })) });
  const facts = [fact("estimatedFeeWon", a.estimatedFeeWon === b.estimatedFeeWon
    ? "선택한 조건에서 두 주차장의 예상 요금이 같아요."
    : `${a.estimatedFeeWon < b.estimatedFeeWon ? a.name : b.name} 주차장이 같은 시간 동안 더 저렴해요.`)];
  if (a.hours[0] === b.hours[0] && a.hours[1] === b.hours[1]) {
    facts.push(fact("hours", "선택한 요일의 공시 운영시간이 같아요."));
  } else {
    const aLength = a.hours[1] - a.hours[0];
    const bLength = b.hours[1] - b.hours[0];
    if (aLength !== bLength) {
      facts.push(fact("hours", `${aLength > bLength ? a.name : b.name} 주차장의 공시 운영시간이 더 길어요.`));
    }
  }
  if (a.spaces !== null && b.spaces !== null && a.spaces !== b.spaces) {
    facts.push(fact("spaces", `${a.spaces > b.spaces ? a.name : b.name} 주차장의 공시 주차면수가 더 많아요.`));
  }
  return facts;
}
