"use client";

import { useState, type FormEvent } from "react";
import type { DestinationMatch } from "../lib/destinations.ts";
import type { ParkingPreferences } from "../lib/parking.ts";
import { parkingRequestLimit, requestPreferences, type ParkingRequest } from "../lib/parking-request.ts";
import ParkingFields, { readParkingFields } from "./parking-fields";

export default function DestinationSearch({ disabled, onChoose }: {
  disabled: boolean;
  onChoose: (match: DestinationMatch, preferences?: ParkingPreferences) => void;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<DestinationMatch[] | null>(null);
  const [intent, setIntent] = useState<ParkingRequest | null>(null);
  const [draft, setDraft] = useState<ParkingPreferences | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || disabled) return;
    setMatches(null);
    setIntent(null);
    setDraft(null);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/destinations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const data = await response.json();
      if (response.ok) {
        const request: ParkingRequest | null = data.parkingRequest ?? null;
        setMatches(data.matches);
        setIntent(request);
        if (request) setDraft(requestPreferences(request));
      } else setError(data.message);
    } catch {
      setError("검색 결과를 가져오지 못했어요. 다시 시도하거나 지도에서 직접 지정해 주세요.");
    } finally {
      setPending(false);
    }
  }

  function choose(match: DestinationMatch) {
    const preferences = draft ? readParkingFields(draft) : undefined;
    if (preferences === null) {
      setError("시간과 예산을 확인해 주세요. 주차 시간은 자정까지 설정할 수 있어요.");
      return;
    }
    setQuery(match.name);
    setMatches(null);
    setDraft(null);
    setIntent(null);
    setError("");
    onChoose(match, preferences);
  }

  return (
    <div className="place-search">
      <form className="place-search-form" role="search" aria-label="서울 목적지 검색" onSubmit={search}>
        <label className="sr-only" htmlFor="place-query">목적지 검색</label>
        <input id="place-query" type="search" placeholder="장소명, 주소 또는 주차 요청" autoComplete="off" enterKeyHint="search"
          aria-describedby="place-search-example" value={query} minLength={2} maxLength={parkingRequestLimit} required readOnly={pending} disabled={disabled}
          onChange={event => { setQuery(event.target.value); setMatches(null); setDraft(null); setIntent(null); setError(""); }} />
        <button className="submit" type="submit" disabled={disabled || pending || query.trim().length < 2}>검색</button>
      </form>
      <p id="place-search-example" className="place-search-example">예시 · 토요일 오후 6시 애정마라샹궈에서 2시간, 6천 원 이내로 찾아줘</p>
      {draft && intent && <fieldset className="interpreted-filters">
        <legend>문장에서 정리한 주차 조건</legend>
        <ParkingFields value={draft} disabled={disabled} onChange={value => { setDraft(value); setError(""); }} />
        <p>조건을 확인한 뒤 아래에서 장소를 선택하세요.</p>
        {(intent.dayType === null || intent.arrivalTime === null || intent.durationMinutes === null)
          && <p>시간 조건이 모호하거나 빠진 항목에는 서울 현재 시각 기준의 기본값을 사용했어요.</p>}
        {intent.hasUnsupportedCondition && <p>도보 시간, 실시간 빈자리, 차량 규격 등의 추가 조건은 비교에 적용되지 않아요.</p>}
      </fieldset>}
      <p className="place-search-status" role="status">
        {pending ? "목적지와 주차 조건을 확인하고 있어요." : matches && (matches.length > 0
          ? `${intent?.destinationQuery ? `‘${intent.destinationQuery}’ ` : ""}검색 결과 ${matches.length}곳`
          : "검색 결과가 없어요. 장소명이나 주소를 바꿔 보세요.")}
      </p>
      {error && <p className="notice" role="alert">{error}</p>}
      {matches && matches.length > 0 && <ul className="place-matches" aria-label="목적지 검색 결과">
        {matches.map(match => <li key={JSON.stringify([match.name, match.address, match.category])}>
          <button type="button" disabled={disabled} onClick={() => choose(match)}>
            <span className="place-match-name"><strong>{match.name}</strong>{match.category && <small>{match.category}</small>}</span>
            <span className="place-match-address">{match.address}</span>
          </button>
        </li>)}
      </ul>}
    </div>
  );
}
