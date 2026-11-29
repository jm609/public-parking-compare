import { compareParking, parseConditions } from "../../../lib/parking.ts";
import { parkingLots } from "../../../lib/snapshot.ts";

export async function POST(request: Request) {
  const conditions = parseConditions(await request.json().catch(() => null));
  if (!conditions) {
    return Response.json({ message: "지원 자치구와 요일을 선택하고 주차 시간과 목적지를 확인해 주세요." }, { status: 400 });
  }

  const comparison = compareParking(conditions, parkingLots);
  if (conditions.parkingIds && comparison.candidates.length !== 2) {
    return Response.json({ message: "현재 조건에 맞는 주차장 두 곳을 다시 골라 주세요." }, { status: 400 });
  }
  return Response.json({ ...comparison, conditions });
}
