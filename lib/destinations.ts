import type { Coordinates, District } from "./parking.ts";

export type DestinationMatch = { name: string; address: string; category?: string; coordinates: Coordinates };
export const destinationQueryLimit = 80;
export const businessSource = "https://www.data.go.kr/data/15083033/fileData.do";

export function normalizeDestinationName(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// Station coordinates from the Seoul Metro public 1–8 line dataset.
export const stationSource = "https://www.data.go.kr/data/15099316/fileData.do";
export const destinations: Record<District, { name: string; coordinates: Coordinates }> = {
  마포구: { name: "합정역", coordinates: { lat: 37.550025, lng: 126.914557 } },
  성북구: { name: "성신여대입구역", coordinates: { lat: 37.592782, lng: 127.017338 } },
  동대문구: { name: "청량리역", coordinates: { lat: 37.580148, lng: 127.045063 } },
  종로구: { name: "광화문역", coordinates: { lat: 37.570545, lng: 126.976568 } },
  중구: { name: "을지로입구역", coordinates: { lat: 37.565998, lng: 126.982569 } },
};
