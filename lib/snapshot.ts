import snapshot from "../data/mapo-parking.json" with { type: "json" };
import { isDayType, type Hours, type ParkingLot } from "./parking.ts";

function readHours(values: number[] | null): Hours | null {
  if (values?.length !== 2) return null;
  const [opens, closes] = values;
  return Number.isInteger(opens) && Number.isInteger(closes) && opens >= 0 && closes <= 1440 && opens < closes
    ? [opens, closes]
    : null;
}

export const parkingLots: ParkingLot[] = snapshot.records.map(({ hours, freeDays, tariff, ...lot }) => {
  const rounding = tariff?.rounding;
  const reportedFreeDays: readonly string[] = freeDays;
  return {
    ...lot,
    hours: {
      weekday: readHours(hours.weekday),
      saturday: readHours(hours.saturday),
      holiday: readHours(hours.holiday),
    },
    freeDays: reportedFreeDays.filter(isDayType),
    tariff: tariff && (rounding === "ceil" || rounding === "exact") ? { ...tariff, rounding } : null,
  };
});

export const { sources, checkedOn } = snapshot;
