"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { dayLabels, districts, example, formatDistance, formatTime, isDistrict, type Candidate, type Comparison, type Conditions, type Coordinates, type District, type Evidence, type EvidenceField } from "../lib/parking.ts";
import { destinations, stationSource } from "../lib/destinations.ts";
import type { DistrictSource } from "../lib/snapshot.ts";

const ParkingMap = dynamic(() => import("./parking-map"), { ssr: false, loading: () => <p className="notice" role="status">지도를 여는 중이에요.</p> });
const noOptions: Candidate[] = [];
const money = new Intl.NumberFormat("ko-KR");
const dayTypes = Object.keys(dayLabels) as Conditions["dayType"][];
const fieldLabels: Record<EvidenceField, string> = {
  estimatedFeeWon: "예상 요금",
  hours: "운영시간",
  spaces: "공시 주차면수",
  distanceM: "직선거리",
};

function fieldId({ parkingId, field }: Evidence) {
  return `${parkingId}-${field}`;
}

function ParkingResult({ lot, letter, selected, hasOrigin }: { lot: Candidate; letter: string; selected: string | null; hasOrigin: boolean }) {
  const id = (field: EvidenceField) => fieldId({ parkingId: lot.id, field });
  return (
    <article className="result-lot" aria-labelledby={`${lot.id}-title`}>
      <div className="lot-heading">
        <span className="letter">{letter}</span>
        <div>
          <h3 id={`${lot.id}-title`}>{lot.name} 공영주차장</h3>
          <p>{lot.address}</p>
        </div>
      </div>
      <dl>
        <div id={id("estimatedFeeWon")} data-selected={selected === id("estimatedFeeWon")} tabIndex={-1} className="price">
          <dt>예상 요금</dt>
          <dd><strong>{money.format(lot.estimatedFeeWon)}<span>원</span></strong>
            <small>{lot.tariff ? `${lot.tariff.baseMinutes}분당 ${money.format(lot.tariff.baseFeeWon)}원` : "선택한 요일 무료"}</small></dd>
        </div>
        <div id={id("hours")} data-selected={selected === id("hours")} tabIndex={-1}>
          <dt>운영시간</dt><dd>{formatTime(lot.hours[0])}–{formatTime(lot.hours[1])}</dd>
        </div>
        <div id={id("spaces")} data-selected={selected === id("spaces")} tabIndex={-1}>
          <dt>공시 주차면수</dt><dd>{lot.spaces === null ? "확인 필요" : `${money.format(lot.spaces)}면`}</dd>
        </div>
        {hasOrigin && <div id={id("distanceM")} data-selected={selected === id("distanceM")} tabIndex={-1}>
          <dt>목적지까지 직선거리</dt><dd>{lot.distanceM === null ? "위치 확인 필요" : formatDistance(lot.distanceM)}</dd>
        </div>}
      </dl>
      {lot.notes.map(note => <p className="lot-note" key={note}>{note}</p>)}
      <p className="as-of">공공데이터 기준일 {lot.referenceDate} · <a href={lot.sourceUrl}>관리기관 안내</a>
        {lot.coordinateSourceUrl && <> · <a href={lot.coordinateSourceUrl}>위치 출처</a></>}
      </p>
    </article>
  );
}

export default function ParkingWorkspace({ initial, sources }: {
  initial: Comparison;
  sources: Record<District, DistrictSource>;
}) {
  const [conditions, setConditions] = useState<Conditions>(example);
  const [result, setResult] = useState<Comparison | null>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [destinationName, setDestinationName] = useState("");
  const [mapOpen, setMapOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [activeLot, setActiveLot] = useState<string | null>(null);
  const [selection, setSelection] = useState<string[]>(initial.candidates.map(lot => lot.id));
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const destinationTrigger = useRef<HTMLButtonElement>(null);
  const mapPanel = useRef<HTMLDivElement>(null);
  const [arrivalHour, arrivalMinute] = conditions.arrivalTime.split(":");
  const station = destinations[conditions.district];
  const source = sources[result?.conditions.district ?? conditions.district];
  const searchChanged = conditions.origin?.lat !== result?.conditions.origin?.lat
    || conditions.origin?.lng !== result?.conditions.origin?.lng
    || (conditions.sort ?? "price") !== (result?.conditions.sort ?? "price");

  useEffect(() => {
    if (!picking) return;
    mapPanel.current?.focus({ preventScroll: true });
    mapPanel.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [picking]);

  async function compare(next: Conditions, { summarize = true } = {}) {
    setPending(true);
    setError("");
    setSelected(null);
    if (summarize) {
      resultHeading.current?.focus({ preventScroll: true });
      resultHeading.current?.scrollIntoView({ block: "start" });
    }
    try {
      const response = await fetch(summarize ? "/api/compare" : "/api/compare?summary=off", {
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
    const arrivalTime = formatTime(Number(arrivalHour) * 60 + Number(arrivalMinute));
    const next = { ...conditions, arrivalTime };
    setConditions(next);
    void compare(next);
  }

  function changeArrival(part: "hour" | "minute", value: string) {
    setConditions(current => {
      const [hour, minute] = current.arrivalTime.split(":");
      return { ...current, arrivalTime: part === "hour" ? `${value}:${minute}` : `${hour}:${value}` };
    });
  }

  function changeDistrict(value: string) {
    if (!isDistrict(value) || value === conditions.district || pending) return;
    const { dayType, arrivalTime, durationMinutes } = result?.conditions ?? initial.conditions;
    setConditions(current => ({ ...current, district: value, origin: undefined, sort: undefined }));
    setDestinationName("");
    setPicking(false);
    setResult(null);
    setSelection([]);
    setActiveLot(null);
    void compare({ district: value, dayType, arrivalTime, durationMinutes }, { summarize: false });
  }

  function setDestination(origin: Coordinates | undefined, name: string) {
    if (pending) return;
    setConditions(current => ({ ...current, origin, sort: origin ? current.sort : undefined }));
    setDestinationName(name);
    setPicking(false);
  }

  function returnToDestinationControls() {
    destinationTrigger.current?.focus({ preventScroll: true });
    destinationTrigger.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }

  function pickDestination(point: Coordinates) {
    if (pending) return;
    setDestination(point, "선택한 지도 위치");
    returnToDestinationControls();
  }

  function selectOnMap(id: string) {
    setActiveLot(id);
    document.getElementById(`parking-option-${id}`)?.scrollIntoView({ block: "nearest" });
  }

  function toggleSelection(id: string) {
    setActiveLot(id);
    setSelection(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  function highlight(reference: Evidence) {
    const id = fieldId(reference);
    setSelected(id);
    const row = document.getElementById(id);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <header className="site-header" id="top">
        <div className="shell site-nav">
          <a className="brand" href="#top"><span aria-hidden="true">P</span>서울 공영주차 비교</a>
          <nav aria-label="페이지 바로가기">
            <a href="#result-title">비교 결과</a>
            <a href="#sources">데이터 출처</a>
          </nav>
        </div>
      </header>
      <main>
        <section className="search" aria-labelledby="page-title">
          <div className="hero-visual">
            <Image className="hero-photo" src="/mapo-parking-night.webp" alt="" fill sizes="100vw" preload unoptimized />
            <div className="shell hero-copy">
              <h1 id="page-title"><span>서울에서</span><span>어디에 주차할까요?</span></h1>
              <p>지역과 시간을 고르고, 목적지까지의 거리와<br className="hero-break" /> 공영주차장의 예상 요금을 함께 비교해요.</p>
            </div>
          </div>
          <form className="shell search-form" onSubmit={submit}>
            <div className="form-grid">
              <label className="district-field"><span>지역</span><select value={conditions.district} disabled={pending} onChange={event => changeDistrict(event.target.value)}>
                {districts.map(district => <option key={district}>{district}</option>)}
              </select></label>
              <div className="condition-field day-field" role="group" aria-labelledby="day-label">
                <span className="condition-label" id="day-label">요일</span>
                <div className="day-options">
                  {dayTypes.map(day => (
                    <label key={day}>
                      <input className="sr-only" type="radio" name="parking-day" value={day} checked={conditions.dayType === day} disabled={pending}
                        onChange={() => setConditions(current => ({ ...current, dayType: day }))} />
                      <span>{dayLabels[day]}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="condition-field time-field" role="group" aria-labelledby="arrival-label">
                <span className="condition-label" id="arrival-label">시작 시각</span>
                <div className="time-pair">
                  <input type="number" aria-label="시작 시각 시" inputMode="numeric" min={0} max={23} required placeholder="00"
                    value={arrivalHour} disabled={pending} onChange={event => changeArrival("hour", event.target.value)} />
                  <span aria-hidden="true">:</span>
                  <input type="number" aria-label="시작 시각 분" inputMode="numeric" min={0} max={59} required placeholder="00"
                    value={arrivalMinute} disabled={pending} onChange={event => changeArrival("minute", event.target.value)} />
                </div>
              </div>
              <label className="duration-field"><span>이용 시간 (분)</span><input type="number" min={5} max={1440} step={5} required value={conditions.durationMinutes || ""} disabled={pending} onChange={event => setConditions({ ...conditions, durationMinutes: Number(event.target.value) })} /></label>
              <button className="submit" type="submit" disabled={pending}>{pending ? "비교 중…" : "주차장 비교"}<span className="arrow" aria-hidden="true" /></button>
            </div>
            <div className="search-extras">
              <div className="destination-controls" aria-label="목적지와 정렬">
                <span className="destination-label" role="status">{picking ? "지도에서 목적지를 눌러 주세요" : destinationName ? `목적지 · ${destinationName}` : "목적지 선택"}</span>
                <button className="control" type="button" disabled={pending} onClick={() => setDestination(station.coordinates, station.name)}>{station.name}</button>
                <button className="control" type="button" ref={destinationTrigger} aria-controls={mapOpen ? "destination-map" : undefined} aria-pressed={picking}
                  disabled={pending} onClick={() => { setMapOpen(true); setPicking(!picking); }}>지도에서 지정</button>
                {conditions.origin && <button className="control" type="button" disabled={pending} onClick={() => setDestination(undefined, "")}>목적지 지우기</button>}
                <label className="sort-choice"><span className="sr-only">정렬 방식</span><select value={conditions.sort ?? "price"} disabled={pending} onChange={event => setConditions(current => ({ ...current, sort: event.target.value === "distance" ? "distance" : "price" }))}>
                  <option value="price">요금순</option><option value="distance" disabled={!conditions.origin}>거리순</option>
                </select></label>
                {searchChanged && !picking && <span className="destination-label">주차장 비교를 눌러 적용하세요.</span>}
              </div>
              <button className="preset" type="button" disabled={pending} onClick={() => {
                const next = { ...example, district: conditions.district, origin: conditions.origin, sort: conditions.sort };
                setConditions(next);
                void compare(next);
              }}>토요일 2시간 예시</button>
            </div>
          </form>
        </section>

        <section className="shell result" aria-labelledby="result-title">
          <div className="result-heading">
            <h2 id="result-title" ref={resultHeading} tabIndex={-1}>비교 결과</h2>
            {result && <p>{result.conditions.district} · {dayLabels[result.conditions.dayType]} {result.conditions.arrivalTime}부터 {result.conditions.durationMinutes}분 · {result.conditions.sort === "distance" ? "거리순" : "요금순"} <span>· {result.matches}곳 일치</span></p>}
          </div>
          {pending && <p className="notice loading" role="status">운영시간과 요금을 확인하고 있어요.</p>}
          {error && <p className="notice" role="alert">{error}</p>}
          {result && (
            <>
              {result.candidates.length === 0 && <p className="notice">선택한 시간에 요금을 계산할 수 있는 주차장이 없어요. 시작 시각이나 이용 시간을 바꿔 보세요.</p>}
              {result.candidates.length === 1 && <p className="notice">선택한 조건에 맞는 주차장이 한 곳 있어요.</p>}
              {result.candidates.length > 0 && <div className="lots">
                {result.candidates.map((lot, index) => <ParkingResult key={lot.id} lot={lot} letter={index === 0 ? "A" : "B"} selected={selected} hasOrigin={!!result.conditions.origin} />)}
              </div>}
              {result.analysis.mode === "gemini" && (
                <section className="analysis" aria-labelledby="analysis-title">
                  <h3 id="analysis-title">Gemini 요약</h3>
                  <div className="analysis-content">
                    <p>{result.analysis.fact.text}</p>
                    <div className="evidence">
                      {result.analysis.fact.evidence.map(reference => (
                        <button type="button" key={fieldId(reference)} aria-controls={fieldId(reference)} aria-pressed={selected === fieldId(reference)} onClick={() => highlight(reference)}>
                          {result.candidates[0]?.id === reference.parkingId ? "A" : "B"} {fieldLabels[reference.field]}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}
              {result.analysis.mode === "unconfigured" && <p className="analysis-note">Gemini 키를 설정하면 비교 요약을 볼 수 있어요.</p>}
              {result.analysis.mode === "unavailable" && <p className="analysis-note">AI 요약이 일시적으로 불가능합니다. 비교 카드의 계산값을 확인할 수 있어요.</p>}
              {result.review.length > 0 && <details><summary>확인 필요한 주차장 {result.review.length}곳</summary><ul>
                {result.review.map(lot => <li key={lot.id}>{lot.name} · {lot.reason}</li>)}
              </ul></details>}
            </>
          )}
          {!result && !pending && !error && <p className="notice">{conditions.district}의 주차 조건을 입력하고 비교해 보세요.</p>}
          <section className="parking-explorer" aria-labelledby="options-title">
            <div className="explorer-heading">
              <h3 id="options-title">후보 주차장{result && ` ${result.options.length}곳`}</h3>
              <button className="control" type="button" aria-expanded={mapOpen} onClick={() => { setMapOpen(!mapOpen); setPicking(false); }}>{mapOpen ? "지도 닫기" : "지도 보기"}</button>
            </div>
            <div className="explorer-layout" data-map={mapOpen}>
              {mapOpen && (
                <div className="map-panel" id="destination-map" ref={mapPanel} tabIndex={-1} role="group"
                  aria-label={picking ? "목적지 지정" : "주차장 지도"} aria-describedby={picking ? "map-pick-help" : undefined}>
                  {picking && (
                    <div className="map-picker-controls">
                      <p id="map-pick-help">지도에서 목적지로 삼을 지점을 눌러 주세요.</p>
                      <button className="control" type="button" onClick={() => { setPicking(false); returnToDestinationControls(); }}>지정 취소</button>
                    </div>
                  )}
                  <ParkingMap center={station.coordinates} options={result?.options ?? noOptions} origin={conditions.origin} activeId={activeLot} picking={picking}
                    onSelect={selectOnMap} onPick={pickDestination} />
                </div>
              )}
              {result && result.options.length > 0 && <div className="option-panel">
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
                      <a href={lot.coordinates
                        ? `https://map.kakao.com/link/map/${encodeURIComponent(lot.name)},${lot.coordinates.lat},${lot.coordinates.lng}`
                        : `https://map.kakao.com/?q=${encodeURIComponent(lot.address)}`}>지도 앱에서 열기</a>
                    </div>
                  </li>)}
                </ol>
                <p className="selection-help">{selection.length}/2곳 선택 · 현재 선택을 눌러 해제할 수 있어요.</p>
                <button className="control compare-selection" type="button" disabled={pending || selection.length !== 2} onClick={() => void compare({ ...result.conditions, parkingIds: [selection[0], selection[1]] })}>
                  선택한 두 곳 비교
                </button>
              </div>}
            </div>
          </section>
        </section>

        <footer className="shell" id="sources">
          <p>승용차 일반 시간제 기준 예상액입니다. 할인과 일일권은 현장 안내를 확인하세요.</p>
          <div><a href={source.dataset}>공공데이터포털</a><a href={source.operator}>관리기관 요금 안내</a><a href={stationSource}>지하철역 좌표 출처</a><span>안내 대조 {source.checkedOn}</span></div>
        </footer>
      </main>
    </>
  );
}
