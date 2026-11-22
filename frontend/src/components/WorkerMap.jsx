import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useAppearance } from './AppearanceProvider';

export default function WorkerMap({ workers, origin, onViewProfile }) {
  const { palette } = useAppearance();
  const mapElement = useRef(null);
  const mapInstance = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    if (!mapElement.current || mapInstance.current) return;
    const center = [origin?.latitude ?? 12.75, origin?.longitude ?? 121.49];
    const map = L.map(mapElement.current, { scrollWheelZoom: false }).setView(center, 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    layer.current = L.layerGroup().addTo(map);
    mapInstance.current = map;
    const resize = setTimeout(() => map.invalidateSize(), 200);
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => map.invalidateSize())
      : null;
    observer?.observe(mapElement.current);
    return () => {
      clearTimeout(resize);
      observer?.disconnect();
      map.remove();
      mapInstance.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    const markers = layer.current;
    if (!map || !markers) return;
    markers.clearLayers();
    const center = [origin?.latitude ?? 12.75, origin?.longitude ?? 121.49];
    const originMarker = L.circleMarker(center, { radius: 8, color: palette.primary, fillOpacity: 0.9 })
      .bindTooltip(origin?.label || "Bongabong reference point").addTo(markers);
    const bounds = [originMarker.getLatLng()];
    for (const w of workers) {
      if (w.latitude == null || w.longitude == null || !Number.isFinite(Number(w.latitude)) || !Number.isFinite(Number(w.longitude))) continue;
      const lat = Number(w.latitude), lng = Number(w.longitude);
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      // DOM nodes prevent worker-provided text from being interpreted as HTML.
      const popup = document.createElement("div");
      const title = document.createElement(onViewProfile ? 'button' : 'strong');
      title.textContent = w.full_name || "Worker";
      if (onViewProfile) {
        title.type = 'button';
        title.className = 'hc-worker-name';
        title.setAttribute('aria-label', `View ${w.full_name || 'worker'}'s profile`);
        title.addEventListener('click', () => onViewProfile(w));
      }
      const details = document.createElement("p");
      details.textContent = `${w.skills?.map(s => s.category_name).join(", ") || "No skills listed"} · Rank ${w.ranking_score ?? "—"}`;
      popup.append(title, details);
      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: w.is_available ? palette.success : palette.muted,
        fillColor: w.is_available ? palette.success : palette.muted,
        fillOpacity: 0.85
      }).bindPopup(popup).addTo(markers);
      bounds.push(marker.getLatLng());
    }
    map.fitBounds(L.latLngBounds(bounds).pad(0.15), { maxZoom: 14 });
    setTimeout(() => map.invalidateSize(), 0);
  }, [workers, origin, palette, onViewProfile]);

  return <div ref={mapElement} style={{ height: "100%", minHeight: 360, width: "100%" }} aria-label="Interactive map of worker locations" />;
}
