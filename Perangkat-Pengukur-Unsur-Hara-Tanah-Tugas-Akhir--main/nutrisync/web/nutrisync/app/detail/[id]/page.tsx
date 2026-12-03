// app/detail/[id]/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import type { Measurement } from "@/lib/types";
import { getMeasurementId } from "@/lib/types";
import MeasurementMap from "@/components/MeasurementMap";
import "./detail.css";

function resolveApiBase(): string {
  const envBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").trim();
  if (envBase) return envBase.replace(/\/$/, "");
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;
    return `${protocol}//${hostname}:8080`;
  }
  return "http://localhost:8080";
}

function fmtTime(ts?: string | null) {
  if (!ts) return "Tidak tersedia";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "full",
      timeStyle: "medium",
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

function fmtNum(v: number | null | undefined, maxFractionDigits = 1): string {
  if (v === null || v === undefined) return "—";
  if (Number.isNaN(v)) return "—";
  try {
    return new Intl.NumberFormat("id-ID", { maximumFractionDigits: maxFractionDigits }).format(v);
  } catch {
    return String(v);
  }
}

function getProgressWidth(value: number | null | undefined, max: number = 200): string {
  const num = Number(value);
  if (isNaN(num) || num <= 0) return "0%";
  const percent = (num / max) * 100;
  return `${Math.min(percent, 100)}%`;
}

export default function DetailPage() {
  const params = useParams();
  const router = useRouter();
  const idParam = params?.id as string;

  const [data, setData] = useState<Measurement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!idParam || idParam.trim() === "") {
      setError("ID tidak valid");
      setLoading(false);
      return;
    }

    const token = localStorage.getItem("nutrisync_token");
    if (!token) {
      router.push("/login");
      return;
    }

    async function fetchMeasurement() {
      try {
        setLoading(true);
        const base = resolveApiBase();
        const res = await fetch(`${base}/api/measurements/${idParam}`, {
          cache: "no-store",
          headers: {
            "Authorization": `Bearer ${token}`
          },
        });

        if (res.status === 401) {
          localStorage.removeItem("nutrisync_token");
          router.push("/login");
          return;
        }

        if (res.status === 404) {
          setError("Data pengukuran tidak ditemukan.");
          return;
        }

        if (!res.ok) {
          throw new Error(`Gagal memuat data (${res.status})`);
        }

        const json = await res.json();
        setData(json);
      } catch (err: any) {
        setError(err.message || "Gagal mengambil data dari server.");
      } finally {
        setLoading(false);
      }
    }

    fetchMeasurement();
  }, [idParam, router]);

  if (loading) {
    return (
      <div className="grid-container bg-slate-900 min-h-screen flex items-center justify-center">
        <div className="loading-state text-slate-400">Memuat detail pengukuran...</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid-container min-h-screen p-8 text-white flex flex-col items-center justify-center">
        <div className="max-w-xl w-auto bg-slate-800 p-6 rounded-xl border border-rose-500/30 text-center">
          <h1 className="text-xl font-bold text-rose-400 mb-2">Gagal Memuat Data</h1>
          <p className="text-slate-300 mb-6">{error || "Data tidak ditemukan."}</p>
          <Link href="/" className="btn-back inline-block px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-white">
            ← Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const id = getMeasurementId(data);
  const lat = data.location?.latitude ?? null;
  const lon = data.location?.longitude ?? null;
  const hasCoord =
    typeof lat === "number" &&
    typeof lon === "number" &&
    !Number.isNaN(lat) &&
    !Number.isNaN(lon);
  const noteText = data.note?.trim() || "Tidak ada keterangan";

  return (
    <div className="grid-container">
      <header className="header">
        <div className="header-title">
          <div className="header-title__main">Detail Pengukuran</div>
          <div className="header-title__sub">Informasi lengkap satu data pengukuran</div>
        </div>
        <div className="header-actions">
          <Link className="btn-back" href="/">← Kembali ke Dashboard</Link>
        </div>
      </header>

      <div className="detail-grid">
        {/* Kolom Kiri */}
        <div className="card">
          <h1 className="detail-title">Data Lengkap Pengukuran</h1>

          <div className="info-grid">
            <div className="info-item">
              <div className="info-label">Oleh User</div>
              <div className="info-value">{data.user || "Tidak tersedia"}</div>
            </div>
            <div className="info-item">
              <div className="info-label">ID Pengukuran</div>
              <div className="info-value mono">{id || "Tidak tersedia"}</div>
            </div>
            <div className="info-item full-width">
              <div className="info-label">Waktu</div>
              <div className="info-value">{fmtTime(data.timestamp)}</div>
            </div>
          </div>

          <div className="note-box">
            <div className="note-icon">📝</div>
            <div>
              <div className="note-label">Keterangan</div>
              <div className="note-text">{noteText}</div>
            </div>
          </div>

          <div className="detail-section">
            <h2 className="section-title">Nilai NPK Tanah</h2>
            <div className="npk-grid">
              <div className="stat-card">
                <div className="stat-label">Nitrogen (N)</div>
                <div className="stat-value">{fmtNum(data.n, 1)}</div>
                <div className="stat-unit">mg/kg</div>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: getProgressWidth(data.n, 200) }}></div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Phosfor (P)</div>
                <div className="stat-value">{fmtNum(data.p, 1)}</div>
                <div className="stat-unit">mg/kg</div>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: getProgressWidth(data.p, 150) }}></div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Kalium (K)</div>
                <div className="stat-value">{fmtNum(data.k, 1)}</div>
                <div className="stat-unit">mg/kg</div>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: getProgressWidth(data.k, 200) }}></div>
                </div>
              </div>
            </div>
          </div>

          <div className="detail-section">
            <h2 className="section-title">Sensor Lingkungan</h2>
            <div className="sensor-grid">
              <div className="sensor-card">
                <div className="sensor-icon">🧪</div>
                <div className="sensor-label">pH</div>
                <div className="sensor-value">{fmtNum(data.ph, 1)}</div>
                <div className="sensor-unit">pH</div>
              </div>
              <div className="sensor-card">
                <div className="sensor-icon">⚡</div>
                <div className="sensor-label">EC</div>
                <div className="sensor-value">{fmtNum(data.ec, 1)}</div>
                <div className="sensor-unit">µS/cm</div>
              </div>
              <div className="sensor-card">
                <div className="sensor-icon">🌡️</div>
                <div className="sensor-label">Suhu</div>
                <div className="sensor-value">{fmtNum(data.temp, 1)}</div>
                <div className="sensor-unit">°C</div>
              </div>
              <div className="sensor-card">
                <div className="sensor-icon">💧</div>
                <div className="sensor-label">Kelembaban</div>
                <div className="sensor-value">{fmtNum(data.hum, 0)}</div>
                <div className="sensor-unit">%</div>
              </div>
            </div>
          </div>
        </div>

        {/* Kolom Kanan - Lokasi */}
        <div className="card location-card">
          <div className="card-header">
            <h2 className="section-title">📍 Lokasi Pengukuran</h2>
            <span className={`badge ${hasCoord ? "badge-success" : "badge-muted"}`}>
              {hasCoord ? "Ada koordinat" : "Tidak ada koordinat"}
            </span>
          </div>

          <div className="location-detail">
            <div className="location-name">{data.location_name || "Tidak tersedia"}</div>
            {hasCoord && (
              <div className="location-coord mono">
                {lat}, {lon}
              </div>
            )}
          </div>

          {hasCoord ? (
            <>
              <div
                style={{
                  height: '300px',
                  borderRadius: 'var(--radius)',
                  overflow: 'hidden',
                  border: '1px solid rgba(255,255,255,0.08)',
                  marginBottom: '20px'
                }}
              >
                <MeasurementMap key={id} points={[data]} />
              </div>
              <div className="action-buttons">
                <a
                  className="btn-primary"
                  href={`https://www.google.com/maps?q=${lat},${lon}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  🗺️ Buka Google Maps
                </a>
                <Link className="btn-outline" href="/">
                  ← Kembali ke Dashboard
                </Link>
              </div>
            </>
          ) : (
            <div className="alert-warning">⚠️ Data ini tidak memiliki koordinat, peta tidak dapat ditampilkan.</div>
          )}
        </div>
      </div>
    </div>
  );
}