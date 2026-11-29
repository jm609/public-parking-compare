"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { Candidate, Coordinates } from "../lib/parking.ts";

const tileUrl = process.env.NEXT_PUBLIC_PARKING_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

type Props = {
  center: Coordinates;
  options: Candidate[];
  origin?: Coordinates;
  activeId: string | null;
  picking?: boolean;
  onSelect?: (id: string) => void;
  onPick?: (point: Coordinates) => void;
};

export default function ParkingMap({ center, options, origin, activeId, picking, onSelect, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const selectionLayer = useRef<L.LayerGroup | null>(null);
  const originLayer = useRef<L.LayerGroup | null>(null);
  const handlers = useRef({ onSelect, onPick, picking });
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    handlers.current = { onSelect, onPick, picking };
  }, [onSelect, onPick, picking]);

  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, {
      scrollWheelZoom: false, minZoom: 11, maxZoom: 19,
      maxBounds: [[37.35, 126.68], [37.78, 127.22]], maxBoundsViscosity: .85,
    });
    mapRef.current = map;
    selectionLayer.current = L.layerGroup().addTo(map);
    originLayer.current = L.layerGroup().addTo(map);
    const tileLayer = L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution,
      referrerPolicy: "strict-origin-when-cross-origin",
    }).on("tileerror", () => setTileError(true));
    tileLayer.addTo(map);
    map.on("click", ({ latlng }: L.LeafletMouseEvent) => {
      if (handlers.current.picking) handlers.current.onPick?.({ lat: latlng.lat, lng: latlng.lng });
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = selectionLayer.current;
    if (!map || !group) return;
    group.clearLayers();
    markers.current.clear();
    const bounds = L.latLngBounds([]);
    for (const lot of options) {
      const { coordinates } = lot;
      if (!coordinates) continue;
      bounds.extend(coordinates);
      const accessibleName = `${lot.name} 주차장`;
      const label = document.createElement("button");
      label.type = "button";
      label.setAttribute("aria-label", accessibleName);
      label.textContent = "P";
      const tooltip = document.createElement("span");
      tooltip.textContent = accessibleName;
      const marker = L.marker(coordinates, {
        title: accessibleName,
        alt: accessibleName,
        keyboard: false,
        icon: L.divIcon({ className: "parking-pin", html: label, iconSize: [32, 32], iconAnchor: [16, 16] }),
      }).bindTooltip(tooltip).addTo(group);
      marker.on("click", () => {
        if (handlers.current.picking) handlers.current.onPick?.(coordinates);
        else handlers.current.onSelect?.(lot.id);
      });
      markers.current.set(lot.id, marker);
    }
    if (bounds.isValid()) map.fitBounds(bounds.extend(center), { padding: [30, 30], maxZoom: 16, animate: false });
    else map.setView(center, 14, { animate: false });
  }, [center, options]);

  useEffect(() => {
    const group = originLayer.current;
    if (!group) return;
    group.clearLayers();
    if (!origin) return;
    const pin = L.circleMarker(origin, { radius: 10, color: "#ffffff", weight: 3, fillColor: "#2563eb", fillOpacity: 1, interactive: false });
    pin.bindTooltip("선택한 목적지").addTo(group);
    mapRef.current?.panInside(origin, { padding: [35, 35], animate: false });
  }, [origin, options]);

  useEffect(() => {
    for (const [id, marker] of markers.current) {
      marker.getElement()?.classList.toggle("parking-pin-active", id === activeId);
      marker.setZIndexOffset(id === activeId ? 1000 : 0);
    }
    const active = activeId ? markers.current.get(activeId) : undefined;
    if (active) mapRef.current?.panInside(active.getLatLng(), { padding: [38, 38], animate: false });
  }, [activeId, options]);

  return (
    <div className="map-wrap">
      <div ref={container} className={`parking-map${picking ? " map-picking" : ""}`} role="region" aria-label={picking ? "목적지 선택 지도" : "공영주차장 위치 지도"} />
      {picking && <button type="button" className="control map-center-action" onClick={() => {
        const point = mapRef.current?.getCenter();
        if (point) onPick?.({ lat: point.lat, lng: point.lng });
      }}>지도 중심을 목적지로 선택</button>}
      {tileError && <p role="status" className="map-status">지도 배경을 불러오지 못했어요. {picking ? "위에서 대표 역을 선택할 수 있어요." : "후보 목록에서 주소와 요금을 확인할 수 있어요."}</p>}
    </div>
  );
}
