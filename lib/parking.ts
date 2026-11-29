export const districts = ["마포구", "성북구", "동대문구", "종로구", "중구"] as const;
export const dayLabels = { weekday: "평일", saturday: "토요일", sunday: "일요일", holiday: "공휴일" };
export type District = typeof districts[number];
export type DayType = keyof typeof dayLabels;
export type Hours = [opens: number, closes: number];
export type Coordinates = { lat: number; lng: number };

export type Conditions = {
  district: District;
  dayType: DayType;
  arrivalTime: string;
  durationMinutes: number;
  origin?: Coordinates;
  sort?: "price" | "distance";
  parkingIds?: [string, string];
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
  initialFreeMinutes?: number;
  dailyCapWon?: number;
};

export type ParkingLot = {
  id: string;
  name: string;
  address: string;
  district: District;
  kind: string;
  hours: Record<DayType, Hours | null>;
  closedDays?: DayType[];
  freeDays: DayType[];
  tariff: Tariff | null;
  spaces: number | null;
  referenceDate: string;
  notes: string[];
  coordinates: Coordinates | null;
  sourceUrl: string;
  coordinateSourceUrl?: string;
};

export type Candidate = Pick<ParkingLot, "id" | "name" | "address" | "kind" | "spaces" | "referenceDate" | "notes" | "coordinates" | "sourceUrl" | "coordinateSourceUrl"> & {
  hours: Hours;
  estimatedFeeWon: number;
  distanceM: number | null;
  tariff: Tariff | null;
};

export const evidenceFields = ["estimatedFeeWon", "hours", "spaces", "distanceM"] as const;
export type EvidenceField = typeof evidenceFields[number];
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
  return typeof value === "string" && Object.hasOwn(dayLabels, value);
}

export function isDistrict(value: unknown): value is District {
  return districts.some(district => district === value);
}

export function readCoordinates(input: unknown): Coordinates | null {
  if (!input || typeof input !== "object") return null;
  const { lat, lng } = input as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 ? { lat, lng } : null;
}

function straightLineMeters(a: Coordinates, b: Coordinates) {
  const toRadians = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * toRadians / 2) ** 2
    + Math.cos(a.lat * toRadians) * Math.cos(b.lat * toRadians) * Math.sin((b.lng - a.lng) * toRadians / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h))));
}

export function formatDistance(meters: number) {
  return meters < 1000 ? `${meters}m` : `${(meters / 1000).toFixed(1)}km`;
}

export function parseConditions(input: unknown): Conditions | null {
  if (!input || typeof input !== "object") return null;
  const { district, dayType, arrivalTime, durationMinutes, origin, sort, parkingIds } = input as Record<string, unknown>;
  if (!isDistrict(district) || !isDayType(dayType)) return null;
  if (typeof arrivalTime !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime)) return null;
  if (typeof durationMinutes !== "number" || !Number.isInteger(durationMinutes) || durationMinutes < 1 || minutes(arrivalTime) + durationMinutes > 1440) return null;
  const conditions: Conditions = { district, dayType, arrivalTime, durationMinutes };
  if (origin !== undefined) {
    const coordinates = readCoordinates(origin);
    if (!coordinates || coordinates.lat < 37 || coordinates.lat > 38 || coordinates.lng < 126 || coordinates.lng > 128) return null;
    conditions.origin = coordinates;
  }
  if (sort !== undefined) {
    if (sort !== "price" && (sort !== "distance" || !conditions.origin)) return null;
    conditions.sort = sort;
  }
  if (parkingIds !== undefined) {
    if (!Array.isArray(parkingIds) || parkingIds.length !== 2) return null;
    const [first, second] = parkingIds;
    if (typeof first !== "string" || typeof second !== "string" || !first || !second || first === second) return null;
    conditions.parkingIds = [first, second];
  }
  return conditions;
}

export function estimateFee(tariff: Tariff | null, duration: number) {
  if (!tariff || !Number.isInteger(duration) || duration < 1) return null;
  const { baseMinutes, baseFeeWon, extraMinutes, extraFeeWon, rounding, initialFreeMinutes = 0 } = tariff;
  if (baseMinutes <= 0 || baseFeeWon < 0 || extraMinutes <= 0 || extraFeeWon < 0 || initialFreeMinutes < 0) return null;
  const billable = duration - initialFreeMinutes;
  if (billable <= 0) return 0;
  const extra = Math.max(0, billable - baseMinutes);
  if (rounding === "exact" && (billable < baseMinutes || extra % extraMinutes !== 0)) return null;
  const fee = baseFeeWon + Math.ceil(extra / extraMinutes) * extraFeeWon;
  return tariff.dailyCapWon === undefined ? fee : Math.min(fee, tariff.dailyCapWon);
}

export function compareParking(conditions: Conditions, lots: readonly ParkingLot[]) {
  const start = minutes(conditions.arrivalTime);
  const end = start + conditions.durationMinutes;
  const options: Candidate[] = [];
  const review: { id: string; name: string; reason: string }[] = [];

  for (const lot of lots) {
    if (lot.district !== conditions.district || lot.closedDays?.includes(conditions.dayType)) continue;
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

    const { id, name, address, kind, spaces, referenceDate, notes, coordinates, sourceUrl, coordinateSourceUrl } = lot;
    const distanceM = conditions.origin && coordinates ? straightLineMeters(conditions.origin, coordinates) : null;
    if (conditions.sort === "distance" && distanceM === null) {
      review.push({ id, name, reason: "위치 확인 필요 · 요금순 목록에서 이용 정보 확인" });
      continue;
    }
    options.push({ id, name, address, kind, spaces, referenceDate, notes, coordinates, sourceUrl, coordinateSourceUrl, hours, distanceM, estimatedFeeWon: fee, tariff: free ? null : lot.tariff });
  }

  options.sort((a, b) => {
    const cost = a.estimatedFeeWon - b.estimatedFeeWon;
    const distance = (a.distanceM ?? Number.MAX_SAFE_INTEGER) - (b.distanceM ?? Number.MAX_SAFE_INTEGER);
    return (conditions.sort === "distance" ? distance || cost : cost || distance) || a.id.localeCompare(b.id);
  });
  const candidates = conditions.parkingIds
    ? conditions.parkingIds.flatMap(id => options.filter(option => option.id === id))
    : options.slice(0, 2);
  return { candidates, options, matches: options.length, review };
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
  if (a.distanceM !== null && b.distanceM !== null && a.distanceM !== b.distanceM) {
    facts.push(fact("distanceM", `${a.distanceM < b.distanceM ? a.name : b.name} 주차장이 목적지에 직선거리로 더 가까워요.`));
  }
  return facts;
}
