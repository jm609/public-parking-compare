import { destinationQueryLimit } from "./destinations.ts";
import { currentParkingTime, isDayType, isParkingBudget, isParkingClock, isParkingDuration, isParkingSort, type ParkingPreferences } from "./parking.ts";

export const parkingRequestLimit = 240;

export type ParkingRequest = {
  destinationQuery: string | null;
  dayType: ParkingPreferences["dayType"] | null;
  arrivalTime: string | null;
  durationMinutes: number | null;
  maxFeeWon: number | null;
  sort: NonNullable<ParkingPreferences["sort"]> | null;
  hasUnsupportedCondition: boolean;
};

export function isParkingRequest(text: string) {
  return /(?:찾아|알려|추천해)\s*(?:줘|주세요)|주차\s*(?:할|하려|하고|예정)|(?:주차비|요금|예산)\s*(?:는|은|최대|[0-9])/.test(text)
    || /(?:평일|주말|공휴일|[월화수목금토일]요일|오늘|내일|모레)\s*(?:오전|오후|아침|저녁|밤|\d{1,2}(?:시|:[0-5]\d))/.test(text)
    || /(?:\d[\d,.]*\s*(?:천|만)?\s*원|무료)\s*(?:이내|이하|미만|까지|로|인\s*곳)|(?:\d+|한|두|세|네|반)\s*시간\s*(?:동안|정도|주차|$)/.test(text);
}

export function parseParkingRequest(input: unknown): ParkingRequest | null {
  if (!input || typeof input !== "object") return null;
  const { destinationQuery, dayType, arrivalTime, durationMinutes, maxFeeWon, sort, hasUnsupportedCondition } = input as Record<string, unknown>;
  const query = typeof destinationQuery === "string" ? destinationQuery.trim().replace(/\s+/g, " ") : destinationQuery;
  if (query !== null && (typeof query !== "string" || query.length < 2 || query.length > destinationQueryLimit)) return null;
  if (dayType !== null && !isDayType(dayType)) return null;
  if (arrivalTime !== null && !isParkingClock(arrivalTime)) return null;
  if (durationMinutes !== null && !isParkingDuration(durationMinutes)) return null;
  if (maxFeeWon !== null && !isParkingBudget(maxFeeWon)) return null;
  if (sort !== null && !isParkingSort(sort)) return null;
  if (typeof hasUnsupportedCondition !== "boolean") return null;
  return { destinationQuery: query, dayType, arrivalTime, durationMinutes, maxFeeWon, sort, hasUnsupportedCondition };
}

export function requestPreferences(request: ParkingRequest, now = new Date()): ParkingPreferences {
  const defaults = currentParkingTime(now);
  const arrivalTime = request.arrivalTime ?? defaults.arrivalTime;
  const [hour, minute] = arrivalTime.split(":").map(Number);
  return {
    dayType: request.dayType ?? defaults.dayType,
    arrivalTime,
    durationMinutes: request.durationMinutes ?? Math.min(60, 1440 - hour * 60 - minute),
    maxFeeWon: request.maxFeeWon ?? undefined,
    sort: request.sort ?? "distance",
  };
}
