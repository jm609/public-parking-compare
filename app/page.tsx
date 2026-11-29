import { districtSources } from "../lib/snapshot.ts";
import ParkingWorkspace from "./workspace";

export default function Page() {
  return <ParkingWorkspace sources={districtSources} />;
}
