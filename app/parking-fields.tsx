"use client";

import { useId } from "react";
import { dayLabels, parseParkingPreferences, type DayType, type ParkingPreferences } from "../lib/parking.ts";

const days = Object.keys(dayLabels) as DayType[];
const sortLabels = { distance: "가까운 순", price: "저렴한 순" } as const;

export function readParkingFields(draft: ParkingPreferences) {
  const [hour, minute] = draft.arrivalTime.split(":");
  if (!hour || !minute) return null;
  return parseParkingPreferences({ ...draft, arrivalTime: `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}` });
}

export default function ParkingFields({ value, onChange, disabled }: {
  value: ParkingPreferences;
  onChange: (value: ParkingPreferences) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [hour, minute] = value.arrivalTime.split(":");

  return (
    <div className="form-grid">
      <div className="condition-field day-field" role="group" aria-labelledby={`${id}-day`}>
        <span className="condition-label" id={`${id}-day`}>요일</span>
        <div className="day-options">
          {days.map(day => <label key={day}>
            <input className="sr-only" type="radio" name={`${id}-day`} checked={value.dayType === day} disabled={disabled}
              onChange={() => onChange({ ...value, dayType: day })} />
            <span>{dayLabels[day]}</span>
          </label>)}
        </div>
      </div>
      <div className="condition-field time-field" role="group" aria-labelledby={`${id}-time`}>
        <span className="condition-label" id={`${id}-time`}>시작 시각</span>
        <div className="time-pair">
          <input type="number" aria-label="시작 시각 시" inputMode="numeric" min={0} max={23} required placeholder="00"
            value={hour} disabled={disabled} onChange={event => onChange({ ...value, arrivalTime: `${event.target.value}:${minute}` })} />
          <span aria-hidden="true">:</span>
          <input type="number" aria-label="시작 시각 분" inputMode="numeric" min={0} max={59} required placeholder="00"
            value={minute} disabled={disabled} onChange={event => onChange({ ...value, arrivalTime: `${hour}:${event.target.value}` })} />
        </div>
      </div>
      <label><span>이용 시간 (분)</span><input type="number" inputMode="numeric" min={1} max={1440} required
        value={value.durationMinutes || ""} disabled={disabled} onChange={event => onChange({ ...value, durationMinutes: Number(event.target.value) })} /></label>
      <label><span>예산 상한 (원)</span><input type="number" inputMode="numeric" min={0} placeholder="제한 없음"
        value={value.maxFeeWon ?? ""} disabled={disabled} onChange={event => onChange({ ...value, maxFeeWon: event.target.value ? Number(event.target.value) : undefined })} /></label>
      <div className="condition-field sort-field" role="group" aria-labelledby={`${id}-sort`}>
        <span className="condition-label" id={`${id}-sort`}>추천 기준</span>
        <div className="day-options sort-options">
          {(["distance", "price"] as const).map(sort => <label key={sort}>
            <input className="sr-only" type="radio" name={`${id}-sort`} checked={(value.sort ?? "distance") === sort} disabled={disabled}
              onChange={() => onChange({ ...value, sort })} />
            <span>{sortLabels[sort]}</span>
          </label>)}
        </div>
      </div>
    </div>
  );
}
