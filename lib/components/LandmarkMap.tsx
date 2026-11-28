"use client";

import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { Landmark } from "@/lib/types";
import { CATEGORY_PIN_COLOR } from "@/lib/categories";
import { useLang } from "@/lib/i18n";

// The Kingdom, with a little room around it.
const SAUDI_BOUNDS: [[number, number], [number, number]] = [
  [16.0, 34.3],
  [32.4, 55.8],
];
const FOCUS_ZOOM = 12;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// A pin: the landmark's photo in a ring of its category's colour (or a
// coloured dot when it has no photo), with a pointer underneath.
function pinHtml(landmark: Landmark, selected: boolean): string {
  const color = CATEGORY_PIN_COLOR[landmark.category];
  const size = selected ? 52 : 38;
  const inner = landmark.image
    ? // A 96px copy from Next's image optimiser, not the full banner photo.
      `<img src="/_next/image?url=${encodeURIComponent(landmark.image)}&w=96&q=70" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;border-radius:50%" />`
    : `<span style="display:block;width:100%;height:100%;border-radius:50%;background:${color}"></span>`;
  return `<div class="map-pin${selected ? " map-pin-selected" : ""}" style="--pin:${color};width:${size}px;height:${size}px">${inner}</div>`;
}

// Real map tiles (Esri's World Topo, which shows the terrain — free to use
// with attribution and no key; CARTO's tiles now need one), with
// nearby landmarks gathered into numbered clusters that open as you zoom.
// Picking a landmark flies the map to it.
export function LandmarkMap({
  landmarks,
  selectedId,
  onSelect,
  scrollZoom = true,
}: {
  landmarks: Landmark[];
  selectedId?: string | null;
  onSelect: (landmark: Landmark | null) => void;
  // Off where the map sits inside a scrolling page, so the page scrolls.
  scrollZoom?: boolean;
}) {
  const { t } = useLang();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const clusterRef = useRef<Leaflet.MarkerClusterGroup | null>(null);
  const markersRef = useRef(new Map<string, Leaflet.Marker>());
  // The latest onSelect, for Leaflet's handlers (set up once).
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });
  // Settles once the map exists, so the effects below run after it.
  const readyRef = useRef<Promise<void> | null>(null);

  // Create the map once. Leaflet touches `window`, so it's loaded here,
  // in the browser, rather than imported at the top.
  useEffect(() => {
    let cancelled = false;
    const markers = markersRef.current;
    readyRef.current = (async () => {
      const L = (await import("leaflet")).default;
      // The cluster plugin attaches itself to the global Leaflet.
      (window as unknown as { L: typeof Leaflet }).L = L;
      await import("leaflet.markercluster");
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        zoomControl: false,
        scrollWheelZoom: scrollZoom,
        minZoom: 5,
        maxBounds: L.latLngBounds(SAUDI_BOUNDS).pad(0.25),
        attributionControl: true,
      });
      L.control.zoom({ position: "topleft" }).addTo(map);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 18,
        attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> — Esri, HERE, Garmin, USGS, NGA',
      }).addTo(map);
      map.fitBounds(SAUDI_BOUNDS);
      map.on("click", () => onSelectRef.current(null));
      mapRef.current = map;
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      clusterRef.current = null;
      markers.clear();
    };
    // Created once; scrollZoom is fixed for a given page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (Re)draw the markers whenever the landmarks shown change.
  useEffect(() => {
    let cancelled = false;
    readyRef.current?.then(() => {
      const L = leafletRef.current;
      const map = mapRef.current;
      if (cancelled || !L || !map) return;
      clusterRef.current?.remove();
      markersRef.current.clear();

      const cluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        maxClusterRadius: 55,
        iconCreateFunction: (c) => {
          const n = c.getChildCount();
          const size = n < 10 ? 40 : n < 50 ? 48 : 58;
          return L.divIcon({
            html: `<div class="map-cluster" style="width:${size}px;height:${size}px"><span>${n}</span></div>`,
            className: "",
            iconSize: [size, size],
          });
        },
      });
      for (const landmark of landmarks) {
        if (landmark.latitude == null || landmark.longitude == null) continue;
        const marker = L.marker([landmark.latitude, landmark.longitude], {
          icon: L.divIcon({ html: pinHtml(landmark, false), className: "", iconSize: [38, 38], iconAnchor: [19, 19] }),
          title: landmark.name,
          riseOnHover: true,
        });
        marker.bindTooltip(escapeHtml(landmark.name), { direction: "top", offset: [0, -20], className: "map-tooltip" });
        marker.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          onSelectRef.current(landmark);
        });
        markersRef.current.set(landmark.id, marker);
        cluster.addLayer(marker);
      }
      cluster.addTo(map);
      clusterRef.current = cluster;
    });
    return () => {
      cancelled = true;
    };
  }, [landmarks]);

  // Fly to the chosen landmark and enlarge its pin; with nothing chosen,
  // ease back out to the whole Kingdom.
  useEffect(() => {
    let cancelled = false;
    readyRef.current?.then(() => {
      const L = leafletRef.current;
      const map = mapRef.current;
      if (cancelled || !L || !map) return;
      for (const [id, marker] of markersRef.current) {
        const landmark = landmarks.find((l) => l.id === id);
        if (!landmark) continue;
        const selected = id === selectedId;
        const size = selected ? 52 : 38;
        marker.setIcon(L.divIcon({ html: pinHtml(landmark, selected), className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] }));
        marker.setZIndexOffset(selected ? 1000 : 0);
      }
      const chosen = selectedId ? markersRef.current.get(selectedId) : undefined;
      if (chosen) {
        // Out of its cluster first, then the flight.
        clusterRef.current?.zoomToShowLayer(chosen, () => map.flyTo(chosen.getLatLng(), Math.max(map.getZoom(), FOCUS_ZOOM), { duration: 1.2 }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId, landmarks]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" style={{ background: "#E9E4D8" }} />
      <button
        onClick={() => {
          onSelect(null);
          mapRef.current?.flyToBounds(SAUDI_BOUNDS, { duration: 1 });
        }}
        className="absolute right-3 top-3 z-[500] rounded-full px-3 py-1.5 text-xs font-bold shadow-md transition hover:scale-105"
        style={{ background: "white", color: "var(--brand-green)" }}
      >
        🇸🇦 {t("كل المملكة", "Whole Kingdom")}
      </button>
    </div>
  );
}
