import { compareParking, example, type Comparison } from "../lib/parking.ts";
import { checkedOn, parkingLots, sources } from "../lib/snapshot.ts";
import ParkingWorkspace from "./workspace";

export default function Page() {
  const initial: Comparison = {
    ...compareParking(example, parkingLots),
    conditions: example,
    analysis: { mode: "not_needed" },
  };
  return <ParkingWorkspace initial={initial} sources={sources} checkedOn={checkedOn} />;
}
