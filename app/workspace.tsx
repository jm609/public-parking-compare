"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { currentParkingTime, dayLabels, districts, example, formatDistance, formatTime, isDistrict, nearbyRadiusM, type Candidate, type Comparison, type Conditions, type Coordinates, type District, type ParkingPreferences } from "../lib/parking.ts";
import { businessSource, destinations, stationSource } from "../lib/destinations.ts";
import type { DistrictSource } from "../lib/snapshot.ts";
import DestinationSearch from "./destination-search";
import ParkingFields, { readParkingFields } from "./parking-fields";

const ParkingMap = dynamic(() => import("./parking-map"), { ssr: false, loading: () => <p className="notice" role="status">지도를 여는 중이에요.</p> });
const noOptions: Candidate[] = [];
const money = new Intl.NumberFormat("ko-KR");

function mapLink(lot: Candidate) {
  return lot.coordinates
    ? `https://map.kakao.com/link/map/${encodeURIComponent(lot.name)},${lot.coordinates.lat},${lot.coordinates.lng}`
    : `https://map.kakao.com/?q=${encodeURIComponent(lot.address)}`;
}

function ParkingResult({ lot, reason }: { lot: Candidate; reason: string }) {
  return (
    <article className="result-lot" aria-labelledby={`${lot.id}-title`}>
      <div className="lot-heading">
        <p className="lot-reason">{reason}</p>
        <h3 id={`${lot.id}-title`}>{lot.name} 공영주차장</h3>
        <p>{lot.address}</p>
      </div>
      <dl>
        <div className="price">
          <dt>예상 요금</dt>
          <dd><strong>{money.format(lot.estimatedFeeWon)}<span>원</span></strong>
            <small>{lot.tariff ? `${lot.tariff.baseMinutes}분당 ${money.format(lot.tariff.baseFeeWon)}원` : "선택한 요일 무료"}</small></dd>
        </div>
        <div>
          <dt>운영시간</dt><dd>{formatTime(lot.hours[0])}–{formatTime(lot.hours[1])}</dd>
        </div>
        <div>
          <dt>공시 주차면수</dt><dd>{lot.spaces === null ? "확인 필요" : `${money.format(lot.spaces)}면`}</dd>
        </div>
        <div>
          <dt>목적지까지 직선거리</dt><dd>{lot.distanceM === null ? "위치 확인 필요" : formatDistance(lot.distanceM)}</dd>
        </div>
      </dl>
      {lot.notes.map(note => <p className="lot-note" key={note}>{note}</p>)}
      <p className="as-of">공공데이터 기준일 {lot.referenceDate} · <a href={lot.sourceUrl}>관리기관 안내</a>
        {lot.coordinateSourceUrl && <> · <a href={lot.coordinateSourceUrl}>위치 출처</a></>}
      </p>
      <a className="control lot-directions" href={mapLink(lot)}>지도 앱에서 열기</a>
    </article>
  );
}

export default function ParkingWorkspace({ sources }: {
  sources: Record<District, DistrictSource>;
}) {
  const [conditions, setConditions] = useState<Conditions>(example);
  const [time, setTime] = useState<ParkingPreferences>(example);
  const [result, setResult] = useState<Comparison | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [destination, setDestination] = useState<{ name: string; address?: string } | null>(null);
  const destinationName = destination?.name ?? "";
  const [mapOpen, setMapOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [mapDistrict, setMapDistrict] = useState<District>(example.district);
  const [activeLot, setActiveLot] = useState<string | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const destinationTrigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const appliedTime = result?.conditions ?? conditions;
  const budgetLabel = appliedTime.maxFeeWon === undefined ? "" : ` · 최대 ${money.format(appliedTime.maxFeeWon)}원`;
  const sortLabel = appliedTime.sort === "price" ? "저렴한 순" : "가까운 순";
  const timeLabel = `${dayLabels[appliedTime.dayType]} ${appliedTime.arrivalTime}부터 ${appliedTime.durationMinutes}분${budgetLabel} · ${sortLabel}`;
  const radius = formatDistance(nearbyRadiusM).replace(".0", "");

  useEffect(() => {
    if (!picking) return;
    picker.current?.focus({ preventScroll: true });
    picker.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [picking]);

  function showResults() {
    resultHeading.current?.focus({ preventScroll: true });
    resultHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  async function compare(next: Conditions) {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        setError(problem?.message ?? "비교 결과를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      const nextResult: Comparison = await response.json();
      setConditions({ ...nextResult.conditions, parkingIds: undefined });
      setResult(nextResult);
      setSelection(nextResult.candidates.map(lot => lot.id));
      setActiveLot(null);
    } catch {
      setError("서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const preferences = readParkingFields(time);
    if (!preferences) {
      setError("시간과 예산을 확인해 주세요. 주차 시간은 자정까지 설정할 수 있어요.");
    } else {
      setTime(preferences);
      const settings = event.currentTarget.closest("details");
      if (settings) settings.open = false;
      void compare({ ...conditions, ...preferences, maxFeeWon: preferences.maxFeeWon });
    }
    showResults();
  }

  function chooseDestination(origin: Coordinates, name: string, district: District, address?: string, preferences?: ParkingPreferences) {
    if (pending) return;
    const next: Conditions = { ...(preferences ?? (destinationName ? conditions : currentParkingTime())), district, origin, nearby: true };
    setConditions(next);
    setTime(next);
    setDestination({ name, address });
    setMapDistrict(district);
    setPicking(false);
    setMapOpen(false);
    setResult(null);
    setSelection([]);
    setActiveLot(null);
    void compare(next);
    requestAnimationFrame(showResults);
  }

  function returnToDestinationControls() {
    destinationTrigger.current?.focus({ preventScroll: true });
    destinationTrigger.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }

  function selectOnMap(id: string) {
    setActiveLot(id);
    document.getElementById(`parking-option-${id}`)?.scrollIntoView({ block: "nearest" });
  }

  function toggleSelection(id: string) {
    setActiveLot(id);
    setSelection(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  return (
    <>
      <header className="site-header" id="top">
        <div className="shell site-nav">
          <a className="brand" href="#top"><span aria-hidden="true">P</span>서울 공영주차 비교</a>
          <nav aria-label="페이지 바로가기">
            {destinationName && <a href="#result-title">추천 주차장</a>}
            <a href="#sources">데이터 출처</a>
          </nav>
        </div>
      </header>
      <main>
        <section className="search" aria-labelledby="page-title">
          <div className="hero-visual">
            <Image className="hero-photo" src="/mapo-parking-night.webp" alt="" fill sizes="100vw" preload unoptimized />
            <div className="shell hero-copy">
              <h1 id="page-title">어디로 가세요?</h1>
              <p>목적지를 고르면 가까운 공영주차장의 거리와 예상 요금을 비교해 드려요.</p>
            </div>
          </div>
          <section className="shell destination-search" aria-labelledby="destination-title">
            <div className="destination-heading">
              <h2 id="destination-title">목적지</h2>
              <button className="control destination-map-trigger" type="button" ref={destinationTrigger}
                aria-controls={picking ? "destination-map" : undefined} aria-expanded={picking} disabled={pending}
                onClick={() => setPicking(!picking)}>지도에서 지정</button>
            </div>
            <DestinationSearch disabled={pending} onChoose={(match, preferences) => chooseDestination(match.coordinates, match.name, mapDistrict, match.address, preferences)} />
            <div className="destination-presets" aria-label="대표 역" role="group">
              {districts.map(district => {
                const station = destinations[district];
                return <button key={district} className="control" type="button" disabled={pending} aria-pressed={destinationName === station.name}
                  onClick={() => chooseDestination(station.coordinates, station.name, district)}>{station.name}<span>{district}</span></button>;
              })}
            </div>
            {!destinationName && <p className="default-time">서울 현재 시각으로 먼저 비교해요. 이용 시간은 결과에서 바꿀 수 있어요.</p>}
            {picking && (
              <div className="map-panel destination-picker" id="destination-map" ref={picker} tabIndex={-1} role="group"
                aria-label="지도에서 목적지 지정" aria-describedby="map-pick-help">
                <div className="map-picker-controls">
                  <p id="map-pick-help">지도에서 목적지를 눌러 주세요.</p>
                  <label className="map-district"><span className="sr-only">지도 중심 지역</span>
                    <select value={mapDistrict} onChange={event => {
                      const district = event.target.value;
                      if (isDistrict(district)) setMapDistrict(district);
                    }}>{districts.map(district => <option key={district}>{district}</option>)}</select>
                  </label>
                  <button className="control" type="button" onClick={() => { setPicking(false); returnToDestinationControls(); }}>지정 취소</button>
                </div>
                <ParkingMap center={destinations[mapDistrict].coordinates} options={noOptions} activeId={null} picking
                  onPick={point => chooseDestination(point, "지도에서 선택한 지점", mapDistrict)} />
              </div>
            )}
          </section>
        </section>

        {destinationName && <section className="shell result" aria-labelledby="result-title">
          <div className="result-heading">
            <div>
              <h2 id="result-title" ref={resultHeading} tabIndex={-1}>추천 주차장</h2>
              <p>{destinationName} · 직선 {radius} 이내{result && <span> · {result.matches}곳</span>}</p>
              {destination?.address && <p className="result-destination-address">{destination.address}</p>}
            </div>
            <a className="control" href="#destination-title">목적지 변경</a>
          </div>
          <details className="time-settings">
            <summary>{timeLabel} <span>주차 조건 변경</span></summary>
            <form onSubmit={submit}>
              <ParkingFields value={time} onChange={setTime} disabled={pending} />
              <button className="submit apply-filters" type="submit" disabled={pending}>조건 적용<span className="arrow" aria-hidden="true" /></button>
            </form>
          </details>
          {pending && <p className="notice loading" role="status">비교 정보를 불러오고 있어요.</p>}
          {error && <p className="notice" role="alert">{error}</p>}
          {result && (
            <>
              {result.candidates.length === 0 && <p className="notice">목적지 주변에 조건에 맞는 공영주차장이 없어요. 이용 시간이나 예산을 바꿔 보세요.</p>}
              {result.candidates.length > 0 && <div className="lots">
                {result.candidates.map((lot, index) => {
                  const closest = result.closestId === lot.id;
                  const cheapest = result.cheapestId === lot.id;
                  let reason = result.conditions.sort === "price" ? "두 번째로 저렴한 곳" : "두 번째로 가까운 곳";
                  if (result.conditions.parkingIds) reason = `선택한 주차장 ${index + 1}`;
                  else if (closest && cheapest) reason = "가장 가까운 곳 · 최저 요금";
                  else if (closest) reason = "가장 가까운 곳";
                  else if (cheapest) reason = "가장 저렴한 곳";
                  return <ParkingResult key={lot.id} lot={lot} reason={reason} />;
                })}
              </div>}
            </>
          )}
          {result && result.options.length > 0 && <details className="parking-explorer">
            <summary>주변 후보 {result.options.length}곳 보기</summary>
            <button className="control" type="button" aria-expanded={mapOpen} onClick={() => setMapOpen(!mapOpen)}>{mapOpen ? "후보 지도 닫기" : "후보 지도 보기"}</button>
            <div className="explorer-layout" data-map={mapOpen}>
              {mapOpen && (
                <ParkingMap center={conditions.origin ?? destinations[conditions.district].coordinates} options={result.options} origin={conditions.origin} activeId={activeLot}
                  onSelect={selectOnMap} />
              )}
              <div className="option-panel">
                <ol className="parking-options" aria-label="검색된 공영주차장">
                  {result.options.map(lot => <li key={lot.id} id={`parking-option-${lot.id}`} data-active={activeLot === lot.id}>
                    <button className="option-info" type="button" onClick={() => setActiveLot(lot.id)} aria-pressed={activeLot === lot.id}>
                      <strong>{lot.name}</strong><span>{lot.address}</span>
                      <span>{money.format(lot.estimatedFeeWon)}원{lot.distanceM !== null && ` · 직선 ${formatDistance(lot.distanceM)}`}{!lot.coordinates && " · 위치 확인 필요"}</span>
                    </button>
                    <div className="option-actions">
                      <button className="control" type="button" aria-label={`${lot.name} 비교 선택`} aria-pressed={selection.includes(lot.id)}
                        disabled={pending || (selection.length === 2 && !selection.includes(lot.id))} onClick={() => toggleSelection(lot.id)}>
                        {selection.includes(lot.id) ? (selection.indexOf(lot.id) === 0 ? "A 선택" : "B 선택") : "비교 선택"}
                      </button>
                      <a href={mapLink(lot)}>지도 앱에서 열기</a>
                    </div>
                  </li>)}
                </ol>
                <p className="selection-help">{selection.length}/2곳 선택 · 다시 누르면 해제돼요.</p>
                <button className="control compare-selection" type="button" disabled={pending || selection.length !== 2} onClick={() => {
                  void compare({ ...result.conditions, parkingIds: [selection[0], selection[1]] });
                  showResults();
                }}>
                  선택한 두 곳 비교
                </button>
              </div>
            </div>
          </details>}
          {result && result.review.length > 0 && <details><summary>정보 확인이 필요한 주차장 {result.review.length}곳</summary><ul>
            {result.review.map(lot => <li key={lot.id}>{lot.name} · {lot.reason}</li>)}
          </ul></details>}
        </section>}

        <footer className="shell" id="sources">
          <p>마포구·성북구·동대문구·종로구·중구 공공데이터 기준입니다. 실시간 빈자리는 현장 안내를 확인하세요.</p>
          <div><a href={stationSource}>지하철역 좌표 출처</a><a href={businessSource}>소상공인시장진흥공단 상가정보</a><a href="https://www.openstreetmap.org/copyright">장소 검색 데이터 © OpenStreetMap 기여자</a>{districts.map(district => <a key={district} href={sources[district].operator}>{district} 주차 안내</a>)}</div>
        </footer>
      </main>
    </>
  );
}
