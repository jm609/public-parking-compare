export const districts = ["마포구", "성북구", "동대문구", "종로구", "중구"] as const;
export const dayLabels = { weekday: "평일", saturday: "토요일", sunday: "일요일", holiday: "공휴일" };
export type District = typeof districts[number];
export type DayType = keyof typeof dayLabels;
export type Hours = [opens: number, closes: number];
export type Coordinates = { lat: number; lng: number };
export const nearbyRadiusM = 2000;

export type ParkingPreferences = {
  dayType: DayType;
  arrivalTime: string;
  durationMinutes: number;
  maxFeeWon?: number;
  sort?: "price" | "distance";
};

export type Conditions = ParkingPreferences & {
  district: District;
  origin?: Coordinates;
  nearby?: true;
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

export type Comparison = ReturnType<typeof compareParking> & { conditions: Conditions };

function minutes(clock: string) {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
}

export function formatTime(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

export function currentParkingTime(now = new Date()): Pick<Conditions, "dayType" | "arrivalTime" | "durationMinutes"> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const weekday = parts.find(part => part.type === "weekday")?.value;
  const hour = Number(parts.find(part => part.type === "hour")?.value);
  const minute = Number(parts.find(part => part.type === "minute")?.value);
  const start = hour * 60 + Math.floor(minute / 5) * 5;
  const dayType: DayType = weekday === "Sat" ? "saturday" : weekday === "Sun" ? "sunday" : "weekday";
  return { dayType, arrivalTime: formatTime(start), durationMinutes: Math.min(60, 1440 - start) };
}

export function isDayType(value: unknown): value is DayType {
  return typeof value === "string" && Object.hasOwn(dayLabels, value);
}

export function isParkingClock(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isParkingDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1440;
}

export function isParkingBudget(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isParkingSort(value: unknown): value is "distance" | "price" {
  return value === "distance" || value === "price";
}

export function parseParkingPreferences(input: unknown): ParkingPreferences | null {
  if (!input || typeof input !== "object") return null;
  const { dayType, arrivalTime, durationMinutes, maxFeeWon, sort } = input as Record<string, unknown>;
  if (!isDayType(dayType) || !isParkingClock(arrivalTime) || !isParkingDuration(durationMinutes)) return null;
  if (minutes(arrivalTime) + durationMinutes > 1440) return null;
  const preferences: ParkingPreferences = { dayType, arrivalTime, durationMinutes };
  if (maxFeeWon !== undefined) {
    if (!isParkingBudget(maxFeeWon)) return null;
    preferences.maxFeeWon = maxFeeWon;
  }
  if (sort !== undefined) {
    if (!isParkingSort(sort)) return null;
    preferences.sort = sort;
  }
  return preferences;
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
  const { district, origin, nearby, parkingIds } = input as Record<string, unknown>;
  const preferences = parseParkingPreferences(input);
  if (!isDistrict(district) || !preferences) return null;
  const conditions: Conditions = { district, ...preferences };
  if (origin !== undefined) {
    const coordinates = readCoordinates(origin);
    if (!coordinates || coordinates.lat < 37 || coordinates.lat > 38 || coordinates.lng < 126 || coordinates.lng > 128) return null;
    conditions.origin = coordinates;
  }
  if (nearby !== undefined) {
    if (nearby !== true || !conditions.origin) return null;
    conditions.nearby = true;
  }
  if (conditions.sort === "distance" && !conditions.origin) return null;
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
  const byDistance = conditions.sort === "distance" || (conditions.nearby === true && conditions.sort !== "price");

  for (const lot of lots) {
    if ((!conditions.nearby && lot.district !== conditions.district) || lot.closedDays?.includes(conditions.dayType)) continue;
    const distanceM = conditions.origin && lot.coordinates ? straightLineMeters(conditions.origin, lot.coordinates) : null;
    if (conditions.nearby && (distanceM === null || distanceM > nearbyRadiusM)) continue;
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

    if (conditions.maxFeeWon !== undefined && fee > conditions.maxFeeWon) continue;

    const { id, name, address, kind, spaces, referenceDate, notes, coordinates, sourceUrl, coordinateSourceUrl } = lot;
    if (byDistance && distanceM === null) {
      review.push({ id, name, reason: "위치 확인 필요 · 요금순 목록에서 이용 정보 확인" });
      continue;
    }
    options.push({ id, name, address, kind, spaces, referenceDate, notes, coordinates, sourceUrl, coordinateSourceUrl, hours, distanceM, estimatedFeeWon: fee, tariff: free ? null : lot.tariff });
  }

  const order = (a: Candidate, b: Candidate, distanceFirst: boolean) => {
    const cost = a.estimatedFeeWon - b.estimatedFeeWon;
    const distance = (a.distanceM ?? Number.MAX_SAFE_INTEGER) - (b.distanceM ?? Number.MAX_SAFE_INTEGER);
    return (distanceFirst ? distance || cost : cost || distance) || a.id.localeCompare(b.id);
  };
  options.sort((a, b) => order(a, b, byDistance));
  const primary = options[0];
  const secondary = conditions.nearby && primary
    ? options.reduce((best, lot) => order(lot, best, !byDistance) < 0 ? lot : best, primary)
    : undefined;
  const recommendations = primary && secondary && primary !== secondary ? [primary, secondary] : options.slice(0, 2);
  const candidates = conditions.parkingIds
    ? conditions.parkingIds.flatMap(id => options.filter(option => option.id === id))
    : recommendations;
  return { candidates, options, matches: options.length, review, closestId: (byDistance ? primary : secondary)?.id,
    cheapestId: (byDistance ? secondary : primary)?.id };
}
