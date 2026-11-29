import mapo from "../data/mapo-parking.json" with { type: "json" };
import seongbuk from "../data/seongbuk-parking.json" with { type: "json" };
import dongdaemun from "../data/dongdaemun-parking.json" with { type: "json" };
import jongno from "../data/jongno-parking.json" with { type: "json" };
import jung from "../data/jung-parking.json" with { type: "json" };
import { districts, isDayType, readCoordinates, type DayType, type District, type Hours, type ParkingLot, type Tariff } from "./parking.ts";

type RawLot = Omit<ParkingLot, "district" | "hours" | "freeDays" | "closedDays" | "tariff" | "coordinates"> & {
  district: string;
  hours: Record<DayType, number[] | null>;
  freeDays: readonly string[];
  closedDays?: readonly string[];
  tariff: (Omit<Tariff, "rounding"> & { rounding: string }) | null;
  coordinates: unknown;
};

export type DistrictSource = { dataset: string; operator: string; checkedOn: string };
type Snapshot = { sources: Omit<DistrictSource, "checkedOn">; checkedOn: string; records: RawLot[] };
const snapshots: Record<District, Snapshot> = { 마포구: mapo, 성북구: seongbuk, 동대문구: dongdaemun, 종로구: jongno, 중구: jung };

function readHours(values: number[] | null): Hours | null {
  if (values?.length !== 2) return null;
  const [opens, closes] = values;
  return Number.isInteger(opens) && Number.isInteger(closes) && opens >= 0 && closes <= 1440 && opens < closes
    ? [opens, closes]
    : null;
}

export const parkingLots: ParkingLot[] = districts.flatMap(district =>
  snapshots[district].records.map(({ hours, freeDays, closedDays, tariff, coordinates, ...lot }) => {
    const rounding = tariff?.rounding;
    return {
      ...lot,
      district,
      hours: {
        weekday: readHours(hours.weekday),
        saturday: readHours(hours.saturday),
        sunday: readHours(hours.sunday),
        holiday: readHours(hours.holiday),
      },
      freeDays: freeDays.filter(isDayType),
      closedDays: closedDays?.filter(isDayType),
      tariff: tariff && (rounding === "ceil" || rounding === "exact") ? { ...tariff, rounding } : null,
      coordinates: readCoordinates(coordinates),
    };
  })
);

export const districtSources = Object.fromEntries(districts.map(district => {
  const { sources, checkedOn } = snapshots[district];
  return [district, { ...sources, checkedOn }];
})) as Record<District, DistrictSource>;
