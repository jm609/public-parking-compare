"use client";

import { useState, type FormEvent } from "react";
import { dayLabels, example, formatTime, type Candidate, type Comparison, type Conditions, type Evidence, type EvidenceField } from "../lib/parking.ts";

const money = new Intl.NumberFormat("ko-KR");
const fieldLabels: Record<EvidenceField, string> = {
  estimatedFeeWon: "예상 요금",
  hours: "운영시간",
  spaces: "공시 주차면수",
};

function fieldId({ parkingId, field }: Evidence) {
  return `${parkingId}-${field}`;
}

function ParkingCard({ lot, letter, selected }: { lot: Candidate; letter: string; selected: string | null }) {
  const id = (field: EvidenceField) => fieldId({ parkingId: lot.id, field });
  return (
    <article className="result-card" aria-labelledby={`${lot.id}-title`}>
      <div className="card-heading">
        <span className="letter" aria-hidden="true">{letter}</span>
        <div><h3 id={`${lot.id}-title`}>{lot.name} 공영주차장</h3><p>{lot.address}</p></div>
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
      </dl>
      {lot.notes.map(note => <p className="lot-note" key={note}>{note}</p>)}
      <p className="as-of">공공데이터 기준일 {lot.referenceDate}</p>
    </article>
  );
}

export default function ParkingWorkspace({ initial, sources, checkedOn }: {
  initial: Comparison;
  sources: { dataset: string; operator: string };
  checkedOn: string;
}) {
  const [conditions, setConditions] = useState<Conditions>(example);
  const [result, setResult] = useState<Comparison | null>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  async function compare(next: Conditions) {
    setPending(true);
    setError("");
    setResult(null);
    setSelected(null);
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
      setResult(await response.json() as Comparison);
    } catch {
      setError("서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void compare(conditions);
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
      <header className="site-header"><div className="shell brand">마포 주차 비교</div></header>
      <main className="shell">
        <section className="search" aria-labelledby="page-title">
          <div>
            <h1 id="page-title">어디에 주차할까요?</h1>
            <p>이용 시간을 정하면 마포구 공영주차장 두 곳의 운영시간과 예상 요금을 비교해요.</p>
          </div>
          <form onSubmit={submit}>
            <div className="form-grid">
              <div className="form-field"><span>지역</span><p>서울 마포구</p></div>
              <label>요일<select value={conditions.dayType} disabled={pending} onChange={event => setConditions({ ...conditions, dayType: event.target.value as Conditions["dayType"] })}>
                {Object.entries(dayLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
              </select></label>
              <label>시작 시각<input type="time" required value={conditions.arrivalTime} disabled={pending} onChange={event => setConditions({ ...conditions, arrivalTime: event.target.value })} /></label>
              <label>이용 시간 (분)<input type="number" min={5} max={1440} step={5} required value={conditions.durationMinutes || ""} disabled={pending} onChange={event => setConditions({ ...conditions, durationMinutes: Number(event.target.value) })} /></label>
            </div>
            <div className="actions">
              <button className="submit" type="submit" disabled={pending}>{pending ? "비교 중…" : "주차장 비교"}</button>
              <button className="preset" type="button" disabled={pending} onClick={() => { setConditions(example); void compare(example); }}>토요일 2시간 예시</button>
            </div>
          </form>
        </section>

        <section className="result" aria-labelledby="result-title" aria-busy={pending}>
          <div className="result-heading">
            <h2 id="result-title">비교 결과</h2>
            {result && <p>{dayLabels[result.conditions.dayType]} {result.conditions.arrivalTime}부터 {result.conditions.durationMinutes}분 · {result.matches}곳 일치</p>}
          </div>
          {pending && <p className="notice" role="status">운영시간과 요금을 확인하고 있어요.</p>}
          {error && <p className="notice" role="alert">{error}</p>}
          {result && (
            <>
              {result.candidates.length === 0 && <p className="notice">선택한 시간에 요금을 계산할 수 있는 주차장이 없어요. 시작 시각이나 이용 시간을 바꿔 보세요.</p>}
              {result.candidates.length === 1 && <p className="notice">선택한 조건에 맞는 주차장이 한 곳 있어요.</p>}
              <div className="cards">
                {result.candidates.map((lot, index) => <ParkingCard key={lot.id} lot={lot} letter={index === 0 ? "A" : "B"} selected={selected} />)}
              </div>
              {result.analysis.mode === "gemini" && (
                <section className="analysis" aria-labelledby="analysis-title">
                  <h3 id="analysis-title">Gemini 요약</h3>
                  <p>{result.analysis.fact.text}</p>
                  <div className="evidence">
                    {result.analysis.fact.evidence.map(reference => (
                      <button type="button" key={fieldId(reference)} aria-pressed={selected === fieldId(reference)} onClick={() => highlight(reference)}>
                        {result.candidates[0]?.id === reference.parkingId ? "A" : "B"} {fieldLabels[reference.field]}
                      </button>
                    ))}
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
        </section>

        <footer>
          <p>승용차 일반 시간제 기준 예상액입니다. 할인과 일일권은 현장 안내를 확인하세요.</p>
          <p><a href={sources.dataset}>공공데이터포털</a> · <a href={sources.operator}>마포구시설관리공단 요금 안내</a> · 안내 대조 {checkedOn}</p>
        </footer>
      </main>
    </>
  );
}
