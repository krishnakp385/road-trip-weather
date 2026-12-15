import { useEffect, useRef } from "react";
import L from "leaflet";
import { KIND_COLOR } from "../lib/weather";
import type { DriveSegment, ViewPoint } from "../lib/view";

type Props = {
  segments: DriveSegment[];
  points: ViewPoint[];
  selectedId: string | null;
  routeKey: string;
  unitsImperial: boolean;
  onSelect: (id: string) => void;
};

export function MapView({ segments, points, selectedId, routeKey, unitsImperial, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const scaleRef = useRef<L.Control.Scale | null>(null);
  const onSelectRef = useRef(onSelect);
  const fittedRef = useRef("");
  onSelectRef.current = onSelect;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapRef.current) return;
    const map = L.map(host, { zoomControl: false, attributionControl: true }).setView([42.3, -85.4], 6);
    L.control.zoom({ position: "topright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(host);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (scaleRef.current) map.removeControl(scaleRef.current);
    scaleRef.current = L.control.scale({ imperial: unitsImperial, metric: !unitsImperial, position: "bottomright" }).addTo(map);
  }, [unitsImperial]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds = L.latLngBounds([]);
    for (const segment of segments) {
      if (segment.coords.length < 2) continue;
      L.polyline(segment.coords, { color: "#1c1915", weight: 9, opacity: 0.85, lineCap: "round", lineJoin: "round" }).addTo(layer);
      L.polyline(segment.coords, { color: KIND_COLOR[segment.kind], weight: 5, opacity: 0.95, lineCap: "round", lineJoin: "round" }).addTo(layer);
      for (const coord of segment.coords) bounds.extend(coord);
    }
    for (const point of points) {
      const selected = point.id === selectedId;
      const marker = L.marker([point.lat, point.lon], {
        icon: L.divIcon({
          className: "wx-icon",
          html: `<span class="pin pin-${point.kind}${selected ? " is-selected" : ""}"></span>`,
          iconSize: selected ? [22, 22] : [16, 16],
          iconAnchor: selected ? [11, 11] : [8, 8],
        }),
        keyboard: true,
        title: `${point.title}, ${point.timeLabel}`,
        zIndexOffset: selected ? 800 : 0,
      });
      marker.bindPopup(popupElement(point), { className: "wx-popup", autoPan: true, closeButton: true });
      marker.on("click", () => onSelectRef.current(point.id));
      marker.addTo(layer);
      if (selected) marker.openPopup();
      bounds.extend([point.lat, point.lon]);
    }
    if (points.length > 0 && fittedRef.current !== routeKey && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [56, 64], maxZoom: 10 });
      fittedRef.current = routeKey;
    }
  }, [segments, points, selectedId, routeKey]);

  return <div ref={hostRef} className="map" role="application" aria-label="Route map" />;
}

function popupElement(point: ViewPoint): HTMLElement {
  const root = document.createElement("div");
  root.className = "wx-pop";
  const title = document.createElement("strong");
  title.textContent = point.title;
  root.appendChild(title);
  addLine(root, `${point.timeLabel} · ${point.dayLabel}`, "pop-time");
  const temp = [point.tempLabel, point.conditionLabel].filter(Boolean).join(" · ");
  addLine(root, temp, "pop-temp");
  if (point.feelsLabel) addLine(root, point.feelsLabel, "pop-muted");
  if (point.precipLabel) addLine(root, `Precipitation ${point.precipLabel}${point.amountLabel ? ` · ${point.amountLabel}` : ""}`, "");
  if (point.windLabel) addLine(root, `Wind ${point.windLabel}`, "");
  if (point.visLabel) addLine(root, `Visibility ${point.visLabel}`, "");
  addLine(root, point.progressLabel, "pop-muted");
  if (point.hazards.length) {
    const list = document.createElement("ul");
    for (const hazard of point.hazards) {
      const item = document.createElement("li");
      item.textContent = hazard.label;
      list.appendChild(item);
    }
    root.appendChild(list);
  }
  return root;
}

function addLine(root: HTMLElement, text: string, className: string) {
  const p = document.createElement("p");
  if (className) p.className = className;
  p.textContent = text;
  root.appendChild(p);
}
