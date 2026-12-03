// components/MeasurementMap.tsx
"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
// @ts-ignore – abaikan error TypeScript pada import CSS
import "leaflet/dist/leaflet.css";
import type { Measurement } from "@/lib/types";

// Perbaiki icon marker Leaflet (hanya jalankan di client)
if (typeof window !== "undefined") {
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
    iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
    shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
  });
}

interface Props {
  points: (Measurement & { isProject?: boolean })[];
}

function getMeasurementId(m: Measurement): string {
  return (m as any).id || (m as any)._id || "";
}

export default function MeasurementMap({ points }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMap = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;

    leafletMap.current = L.map(mapRef.current).setView([-2.5, 118], 5);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(leafletMap.current);

    return () => {
      leafletMap.current?.remove();
      leafletMap.current = null;
    };
  }, []);

  useEffect(() => {
    if (!leafletMap.current) return;

    // Hapus marker lama
    leafletMap.current.eachLayer((layer) => {
      if (layer instanceof L.Marker) {
        leafletMap.current?.removeLayer(layer);
      }
    });

    if (!points || points.length === 0) {
      leafletMap.current.setView([-2.5, 118], 5);
      return;
    }

    const markers: L.Marker[] = [];
    const bounds = L.latLngBounds([]);

    // Hitung rata-rata parameter dari semua points yang masuk
    let totalPh = 0, totalN = 0, totalP = 0, totalK = 0, count = 0;
    points.forEach((m) => {
      if (typeof m.ph === "number" && !isNaN(m.ph)) { totalPh += m.ph; count++; }
      if (typeof m.n === "number" && !isNaN(m.n)) { totalN += m.n; }
      if (typeof m.p === "number" && !isNaN(m.p)) { totalP += m.p; }
      if (typeof m.k === "number" && !isNaN(m.k)) { totalK += m.k; }
    });

    points.forEach((m) => {
      const lat = m.location?.latitude;
      const lng = m.location?.longitude;

      if (typeof lat === "number" && typeof lng === "number" && !isNaN(lat) && !isNaN(lng)) {
        let detailLink = "";
        let linkText = "Lihat detail →";
        if (m.isProject) {
          detailLink = `/project/${encodeURIComponent(getMeasurementId(m))}`;
          linkText = "Lihat Projek →";
        } else {
          detailLink = `/detail/${getMeasurementId(m)}`;
          linkText = "Lihat detail →";
        }

        const popupContent = `
          <div style="color: #0f172a; padding: 4px; max-width: 250px;">
            <strong>${m.user || "User tidak diketahui"}</strong><br/>
            <span style="font-size: 0.85rem;">📍 ${m.location_name || "Lokasi tidak diketahui"}</span><br/>
            <span style="font-size: 0.8rem; color: #475569;">
              N: ${m.n ?? "?"} | P: ${m.p ?? "?"} | K: ${m.k ?? "?"} | pH: ${m.ph ?? "?"}
            </span>
            <br/>
            <a href="${detailLink}" target="_blank" style="color: #10b981; font-weight: 500;">
              ${linkText}
            </a>
          </div>
        `;

        const marker = L.marker([lat, lng]).bindPopup(popupContent);
        marker.addTo(leafletMap.current!);
        markers.push(marker);
        bounds.extend([lat, lng]);
      }
    });

    if (markers.length > 0) {
      leafletMap.current.fitBounds(bounds, { padding: [30, 30] });
    } else {
      leafletMap.current.setView([-2.5, 118], 5);
    }
  }, [points]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: "300px" }}>
      {/* Panel Informasi Agregat Rata-rata Langsung di Peta */}
      {points.length > 0 && (
        <div style={{
          position: "absolute",
          top: "12px",
          right: "12px",
          zIndex: 1000,
          background: "rgba(15, 23, 42, 0.85)",
          color: "#fff",
          padding: "10px 14px",
          borderRadius: "8px",
          fontSize: "0.8rem",
          backdropFilter: "blur(4px)",
          border: "1px solid rgba(255,255,255,0.1)",
          boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.2)"
        }}>
          <strong>📊 Rata-rata Wilayah</strong>
          <div style={{ marginTop: "4px" }}>
            pH: <b>{(points.reduce((acc, curr) => acc + (curr.ph ?? 0), 0) / (points.filter(p => p.ph != null).length || 1)).toFixed(1)}</b> | 
            N: <b>{(points.reduce((acc, curr) => acc + (curr.n ?? 0), 0) / points.length).toFixed(0)}</b> | 
            P: <b>{(points.reduce((acc, curr) => acc + (curr.p ?? 0), 0) / points.length).toFixed(0)}</b> | 
            K: <b>{(points.reduce((acc, curr) => acc + (curr.k ?? 0), 0) / points.length).toFixed(0)}</b>
          </div>
        </div>
      )}
      <div ref={mapRef} style={{ width: "100%", height: "100%", minHeight: "300px" }} />
    </div>
  );
}