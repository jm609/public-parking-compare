import { comparisonFacts, compareParking, parseConditions, type Comparison } from "../../../lib/parking.ts";
import { summarize } from "../../../lib/gemini.ts";
import { parkingLots } from "../../../lib/snapshot.ts";

export async function POST(request: Request) {
  const conditions = parseConditions(await request.json().catch(() => null));
  if (!conditions) {
    return Response.json({ message: "마포구와 올바른 요일을 선택하고, 같은 날 안에 끝나는 주차 시간을 입력해 주세요." }, { status: 400 });
  }

  const comparison = compareParking(conditions, parkingLots);
  const result: Comparison = { ...comparison, conditions, analysis: { mode: "not_needed" } };
  const [a, b] = result.candidates;
  if (!a || !b) return Response.json(result);

  const key = process.env.GEMINI_API_KEY?.trim();
  result.analysis = { mode: key ? "unavailable" : "unconfigured" };
  if (key) {
    try {
      const fact = await summarize(key, comparisonFacts(a, b));
      if (fact) result.analysis = { mode: "gemini", fact };
    } catch {
      // The server-calculated comparison remains available during AI failures.
    }
  }
  return Response.json(result);
}
