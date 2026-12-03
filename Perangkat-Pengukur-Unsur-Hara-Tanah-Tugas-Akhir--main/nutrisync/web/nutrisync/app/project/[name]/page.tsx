"use client";

import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/link";
import { useParams } from "next/navigation";

import type { Measurement, DashboardResponse } from "@/lib/types";
import { safeNumber, getMeasurementId } from "@/lib/types";
import MeasurementMap from "@/components/MeasurementMap";

type AnalysisMode = "soil" | "nutrients" | "land";

const ANALYSIS_OPTIONS: {
  id: AnalysisMode;
  label: string;
  icon: string;
  description: string;
}[] = [
  {
    id: "soil",
    label: "Kondisi tanah",
    icon: "🌱",
    description: "Menilai kondisi umum dan kesuburan tanah.",
  },
  {
    id: "nutrients",
    label: "Analisis hara",
    icon: "🧪",
    description: "Menganalisis pH, nitrogen, fosfor, kalium, dan EC.",
  },
  {
    id: "land",
    label: "Saran lahan",
    icon: "🌾",
    description: "Memberikan saran pengelolaan lahan dan tanaman.",
  },
];

function resolveApiBase(): string {
  const envBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").trim();

  if (envBase) return envBase.replace(/\/$/, "");

  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8080`;
  }

  return "http://localhost:8080";
}

function fmtTime(ts?: string | null): string {
  if (!ts) return "-";

  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(ts));
  } catch {
    return ts;
  }
}

const avg = (arr: number[]): number =>
  arr.length === 0
    ? 0
    : arr.reduce((total, value) => total + value, 0) / arr.length;

function getFertilityStatus(stats: {
  ph: number;
  n: number;
  p: number;
  k: number;
  ec: number;
  temp: number;
  hum: number;
}): string {
  const { ph, n, p, k, ec } = stats;

  if (
    ph >= 5.5 &&
    ph <= 7.5 &&
    n > 20 &&
    p > 10 &&
    k > 20 &&
    ec >= 100 &&
    ec <= 1500
  ) {
    return "Subur";
  }

  if (
    ph < 5 ||
    ph > 8 ||
    n < 10 ||
    p < 5 ||
    k < 10 ||
    ec < 50 ||
    ec > 2500
  ) {
    return "Tidak Subur";
  }

  return "Perlu Perhatian";
}

function getParameterStatus(
  value: number,
  min: number,
  max: number,
  lowCritical: number,
  highCritical: number
): string {
  if (value < lowCritical || value > highCritical) return "Kritis";
  if (value >= min && value <= max) return "Optimal";
  return "Perlu Perhatian";
}

function parameterColor(status: string): string {
  if (status === "Optimal") return "#059669";
  if (status === "Kritis") return "#dc2626";
  return "#d97706";
}

function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};

  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("authToken") ||
    localStorage.getItem("access_token") ||
    "local_session_token";

  let username =
    localStorage.getItem("username") ||
    localStorage.getItem("user") ||
    localStorage.getItem("currentUser") ||
    "";

  if (username.startsWith("{")) {
    try {
      const parsed = JSON.parse(username);
      username = parsed.username || parsed.user || parsed.name || "";
    } catch {
      // Username bukan JSON.
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  if (username) headers["X-Username"] = username;

  return headers;
}

async function createDataSignature(items: Measurement[]): Promise<string> {
  const normalized = items
    .map((m) => ({
      id: getMeasurementId(m),
      timestamp: m.timestamp ?? "",
      ph: m.ph ?? null,
      n: m.n ?? null,
      p: m.p ?? null,
      k: m.k ?? null,
      ec: m.ec ?? null,
      temp: m.temp ?? null,
      hum: m.hum ?? null,
      dpl: m.dpl ?? null,
      project_name: m.project_name ?? "",
    }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const input = JSON.stringify(normalized);

  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(input)
    );

    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  let hash = 2166136261;

  for (let i = 0; i < input.length; i++) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  }

  return (hash >>> 0).toString(16);
}

function buildPrompt(
  mode: AnalysisMode,
  projectName: string,
  measurements: Record<string, unknown>[],
  stats: {
    ph: number;
    n: number;
    p: number;
    k: number;
    ec: number;
    temp: number;
    hum: number;
    dpl: number;
  },
  fertilityStatus: string
): string {
  const common = `
Kamu adalah Nutri AI, asisten analisis tanah dan pertanian.
Gunakan Bahasa Indonesia yang jelas, ringkas, dan langsung pada inti kesimpulan.

Nama proyek: ${projectName}
Jumlah pengukuran: ${measurements.length}
Status kesuburan: ${fertilityStatus}

Rata-rata data sensor:
- pH: ${stats.ph.toFixed(2)}
- Nitrogen (N): ${stats.n.toFixed(2)}
- Fosfor (P): ${stats.p.toFixed(2)}
- Kalium (K): ${stats.k.toFixed(2)}
- EC: ${stats.ec.toFixed(2)} µS/cm
- Suhu: ${stats.temp.toFixed(2)} °C
- Kelembapan: ${stats.hum.toFixed(2)}%
- Ketinggian (DPL): ${stats.dpl > 0 ? stats.dpl.toFixed(0) + ' mdpl' : 'Tidak diketahui'}
`;

  if (mode === "soil") {
    return `${common}
TUGAS: Buatkan ringkasan kondisi tanah secara padat dan langsung pada intinya (maksimal 3-4 poin ringkas) untuk laporan cetak.`;
  }

  if (mode === "nutrients") {
    return `${common}
TUGAS: Buatkan analisis unsur hara esensial (pH, N, P, K, EC) secara padat dan langsung pada inti kesimpulan untuk laporan cetak.`;
  }

  return `${common}
TUGAS: Buatkan saran pengelolaan lahan dan rekomendasi tanaman utama yang paling penting secara ringkas untuk laporan cetak.`;
}

export default function ProjectDetailPage() {
  const params = useParams<{ name: string }>();

  const rawName = Array.isArray(params.name)
    ? params.name[0]
    : params.name;

  let projectName = rawName;

  try {
    projectName = decodeURIComponent(rawName);
  } catch {
    // Gunakan nama asli
  }

  const [items, setItems] = useState<Measurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [selectedMode, setSelectedMode] = useState<AnalysisMode>("soil");
  const [aiError, setAiError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoading(true);
      setLoadError("");

      try {
        const res = await fetch(
          `${resolveApiBase()}/api/measurements`,
          {
            method: "GET",
            headers: getAuthHeaders(),
            cache: "no-store",
          }
        );

        if (!res.ok) {
          const responseText = await res.text().catch(() => "");
          throw new Error(
            `Gagal mengambil pengukuran (${res.status}): ${responseText}`
          );
        }

        const json: unknown = await res.json();
        let allData: Measurement[] = [];

        if (Array.isArray(json)) {
          allData = json as Measurement[];
        } else if (json && typeof json === "object") {
          const obj = json as DashboardResponse & {
            measurements?: Measurement[];
            data_list?: Measurement[];
          };

          if (Array.isArray(obj.dataList)) {
            allData = obj.dataList;
          } else if (Array.isArray(obj.data_list)) {
            allData = obj.data_list;
          } else if (Array.isArray(obj.measurements)) {
            allData = obj.measurements;
          }
        }

        const normalizeProject = (value: unknown): string =>
          String(value ?? "")
            .replace(/\+/g, " ")
            .trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase("id-ID");

        const targetProject = normalizeProject(projectName);

        const projectItems = allData.filter(
          (measurement) =>
            normalizeProject(measurement.project_name) === targetProject
        );

        projectItems.sort((a, b) => {
          const timeA = a.timestamp ? Date.parse(a.timestamp) : 0;
          const timeB = b.timestamp ? Date.parse(b.timestamp) : 0;
          return timeB - timeA;
        });

        if (!cancelled) setItems(projectItems);
      } catch (error) {
        console.error("Gagal memuat pengukuran:", error);

        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Terjadi kesalahan saat mengambil data sensor."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [projectName]);

  const stats = {
    ph: avg(items.map((i) => i.ph ?? 0).filter((v) => v > 0)),
    n: avg(items.map((i) => i.n ?? 0)),
    p: avg(items.map((i) => i.p ?? 0)),
    k: avg(items.map((i) => i.k ?? 0)),
    ec: avg(items.map((i) => i.ec ?? 0)),
    temp: avg(items.map((i) => i.temp ?? 0)),
    hum: avg(items.map((i) => i.hum ?? 0)),
    dpl: avg(items.map((i) => i.dpl ?? 0).filter((v) => v > 0)),
  };

  const fertilityStatus =
    items.length > 0 ? getFertilityStatus(stats) : "Belum Ada Data";

  const loadSavedAnalysis = useCallback(
    async (measurements: Measurement[]) => {
      if (measurements.length === 0) {
        setAiAnalysis("");
        setAiError("");
        return;
      }

      try {
        const signature = await createDataSignature(measurements);

        const query = new URLSearchParams({
          project: projectName,
          signature,
        });

        const res = await fetch(
          `${resolveApiBase()}/api/project-ai-analysis?${query.toString()}`,
          {
            headers: getAuthHeaders(),
            cache: "no-store",
          }
        );

        if (!res.ok) {
          throw new Error(
            `Gagal memuat analisis tersimpan (${res.status})`
          );
        }

        const data = await res.json();

        if (data?.found && typeof data.response === "string") {
          setAiAnalysis(data.response);
        }
      } catch (error) {
        console.error("Gagal memuat analisis tersimpan:", error);
      }
    },
    [projectName]
  );

  useEffect(() => {
    if (!loading) void loadSavedAnalysis(items);
  }, [items, loading, loadSavedAnalysis]);

  const handleGenerateAIAnalysis = async (mode: AnalysisMode) => {
    if (aiLoading) return;

    if (items.length === 0) {
      setAiError("Belum ada data sensor untuk dianalisis.");
      setAiAnalysis("");
      return;
    }

    setSelectedMode(mode);
    setAiLoading(true);
    setAiError("");
    setAiAnalysis("");

    try {
      const signature = await createDataSignature(items);

      const measurements = items.map((m) => ({
        id: getMeasurementId(m),
        timestamp: m.timestamp ?? null,
        ph: m.ph ?? null,
        n: m.n ?? null,
        p: m.p ?? null,
        k: m.k ?? null,
        ec: m.ec ?? null,
        temp: m.temp ?? null,
        hum: m.hum ?? null,
        dpl: m.dpl ?? null,
        location_name: m.location_name ?? null,
        project_name: m.project_name ?? projectName,
        note: m.note ?? null,
      }));

      const promptText = buildPrompt(
        mode,
        projectName,
        measurements,
        stats,
        fertilityStatus
      );

      const res = await fetch(`${resolveApiBase()}/api/nutri-ai`, {
        method: "POST",
        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: promptText,
          project_name: projectName,
          data_signature: signature,
          force_refresh: true,
          measurements,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : `Gagal membuat analisis (HTTP ${res.status})`
        );
      }

      const result =
        typeof data?.response === "string"
          ? data.response
          : typeof data?.text === "string"
            ? data.text
            : "";

      if (!result.trim()) {
        throw new Error("AI tidak mengembalikan hasil analisis.");
      }

      setAiAnalysis(result);
    } catch (error) {
      console.error("Nutri AI error:", error);

      setAiError(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat membuat analisis."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const mapPoints = items.filter(
    (m) =>
      m.location?.latitude != null &&
      m.location?.longitude != null &&
      Number.isFinite(Number(m.location.latitude)) &&
      Number.isFinite(Number(m.location.longitude))
  );

  const handlePrint = () => window.print();

  if (loading) {
    return (
      <div className="grid-container ns-bright-detail">
        <div className="loading-state">Memuat data proyek...</div>
      </div>
    );
  }

  const parameters = [
    {
      name: "pH",
      value: safeNumber(stats.ph, 2),
      optimal: "5.5 – 7.5",
      critical: "< 5.0 atau > 8.0",
      status: getParameterStatus(stats.ph, 5.5, 7.5, 5, 8),
    },
    {
      name: "N (Nitrogen)",
      value: safeNumber(stats.n, 0),
      optimal: "> 20",
      critical: "< 10",
      status: getParameterStatus(stats.n, 20, 999, 10, 999),
    },
    {
      name: "P (Fosfor)",
      value: safeNumber(stats.p, 0),
      optimal: "> 10",
      critical: "< 5",
      status: getParameterStatus(stats.p, 10, 999, 5, 999),
    },
    {
      name: "K (Kalium)",
      value: safeNumber(stats.k, 0),
      optimal: "> 20",
      critical: "< 10",
      status: getParameterStatus(stats.k, 20, 999, 10, 999),
    },
    {
      name: "EC",
      value: `${safeNumber(stats.ec, 0)} µS/cm`,
      optimal: "100 – 1500",
      critical: "< 50 atau > 2500",
      status: getParameterStatus(stats.ec, 100, 1500, 50, 2500),
    },
    {
      name: "DPL (Ketinggian)",
      value: stats.dpl > 0 ? `${safeNumber(stats.dpl, 0)} mdpl` : "-",
      optimal: "-",
      critical: "-",
      status: stats.dpl > 0 ? "Info" : "Tidak ada data",
    },
  ];

  const fertilityBg =
    fertilityStatus === "Subur"
      ? "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)"
      : fertilityStatus === "Tidak Subur"
        ? "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)"
        : "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)";

  const fertilityBorder =
    fertilityStatus === "Subur"
      ? "#10b981"
      : fertilityStatus === "Tidak Subur"
        ? "#ef4444"
        : "#f59e0b";

  const fertilityTextColor =
    fertilityStatus === "Subur"
      ? "#047857"
      : fertilityStatus === "Tidak Subur"
        ? "#b91c1c"
        : "#b45309";

  return (
    <div className="grid-container ns-bright-detail">
      <header className="header ns-detail-header">
        <div className="header-title">
          <div className="header-title__main ns-detail-title">
            📁 Proyek: {projectName}
          </div>
          <div className="header-title__sub ns-detail-sub">
            Terdapat {items.length} data pengukuran
          </div>
        </div>

        <div className="header-actions">
          <Link href="/" className="btn-back">
            ← Kembali
          </Link>

          {items.length > 0 && (
            <button onClick={handlePrint} className="btn print-button">
              🖨️ Cetak Laporan (1 Halaman)
            </button>
          )}
        </div>
      </header>

      {loadError && (
        <div className="card error-card" role="alert">
          <strong>Gagal memuat data sensor</strong>
          <p>{loadError}</p>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card bright-kpi">
          <div className="kpi-icon">🧪</div>
          <div className="kpi-text">
            <h3>Rata-rata pH</h3>
            <div className="value">{safeNumber(stats.ph, 2)}</div>
          </div>
        </div>

        <div className="kpi-card bright-kpi">
          <div className="kpi-icon">🟢</div>
          <div className="kpi-text">
            <h3>Rata-rata N</h3>
            <div className="value">{safeNumber(stats.n, 0)}</div>
          </div>
        </div>

        <div className="kpi-card bright-kpi">
          <div className="kpi-icon">🔵</div>
          <div className="kpi-text">
            <h3>Rata-rata P</h3>
            <div className="value">{safeNumber(stats.p, 0)}</div>
          </div>
        </div>

        <div className="kpi-card bright-kpi">
          <div className="kpi-icon">🟠</div>
          <div className="kpi-text">
            <h3>Rata-rata K</h3>
            <div className="value">{safeNumber(stats.k, 0)}</div>
          </div>
        </div>

        <div
          className="kpi-card fertility-card"
          style={{
            gridColumn: "span 2",
            background: fertilityBg,
            border: `2px solid ${fertilityBorder}`,
          }}
        >
          <div className="kpi-icon fertility-icon">🌾</div>
          <div className="kpi-text">
            <h3>Status Kesuburan Tanah</h3>
            <div
              className="value"
              style={{
                color: fertilityTextColor,
              }}
            >
              {fertilityStatus}
            </div>
            <div className="unit">Berdasarkan parameter rata-rata.</div>
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <section className="card ai-card">
          <div className="ai-heading">
            <div>
              <h2 className="section-title">
                🤖 Nutri AI — Analisis Proyek
              </h2>
              <p className="muted">
                Pilih jenis analisis untuk ditampilkan pada laporan ringkas.
              </p>
            </div>
            <span className="ai-badge">Asisten AI</span>
          </div>

          <div className="analysis-options">
            {ANALYSIS_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`analysis-option ${
                  selectedMode === option.id ? "analysis-option-active" : ""
                }`}
                onClick={() => void handleGenerateAIAnalysis(option.id)}
                disabled={aiLoading}
              >
                <span className="option-icon">{option.icon}</span>
                <span className="option-content">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
              </button>
            ))}
          </div>

          {aiLoading && (
            <div className="ai-loading">
              <span className="spinner" />
              <span>Membuat analisis AI...</span>
            </div>
          )}

          {aiError && (
            <div className="ai-error" role="alert">
              <strong>⚠️ Gagal</strong>
              <p>{aiError}</p>
            </div>
          )}

          {aiAnalysis && !aiLoading && (
            <div className="ai-result">
              <div className="ai-result-heading">
                <strong>Hasil: {selectedMode}</strong>
                <button
                  type="button"
                  className="copy-button"
                  onClick={() => void navigator.clipboard.writeText(aiAnalysis)}
                >
                  📋 Salin Jawaban
                </button>
              </div>

              <div className="ai-response-box">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {aiAnalysis}
                </ReactMarkdown>
              </div>
            </div>
          )}
        </section>
      )}

      {items.length > 0 && (
        <section className="card criteria-card">
          <h2 className="section-title">📊 Kriteria Kesuburan Tanah</h2>
          <div className="table-scroll">
            <table className="dark-table bright-table">
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>Nilai Rata-rata</th>
                  <th>Rentang Optimal</th>
                  <th>Batas Kritis</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {parameters.map((parameter) => (
                  <tr key={parameter.name}>
                    <td><strong>{parameter.name}</strong></td>
                    <td>{parameter.value}</td>
                    <td>{parameter.optimal}</td>
                    <td>{parameter.critical}</td>
                    <td>
                      <span
                        className="status-pill"
                        style={{
                          background:
                            parameter.status === "Info"
                              ? "#64748b"
                              : parameterColor(parameter.status),
                        }}
                      >
                        {parameter.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Bagian yang otomatis disembunyikan saat dicetak (print) agar muat 1 halaman */}
      <div className="print-hide-section">
        {items[0]?.note && (
          <section className="note-box note-section bright-note">
            <div className="note-icon">📝</div>
            <div>
              <div className="note-label">Catatan Terakhir</div>
              <div className="note-text">{items[0].note}</div>
            </div>
          </section>
        )}

        {mapPoints.length > 0 && (
          <section className="card map-card">
            <h2 className="section-title">🗺️ Sebaran Lokasi Pengukuran</h2>
            <div className="map-container">
              <MeasurementMap key={mapPoints.length} points={mapPoints} />
            </div>
          </section>
        )}

        <section className="card raw-card">
          <h2 className="section-title">📋 Rincian Data Pengukuran (Raw Data)</h2>
          <div className="table-scroll">
            <table className="dark-table bright-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Lokasi</th>
                  <th>DPL</th>
                  <th>pH</th>
                  <th>N</th>
                  <th>P</th>
                  <th>K</th>
                  <th>EC</th>
                  <th>Suhu</th>
                  <th>Humidity</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m, idx) => (
                  <tr key={getMeasurementId(m) || idx}>
                    <td>{fmtTime(m.timestamp)}</td>
                    <td>{m.location_name || "-"}</td>
                    <td>{m.dpl != null && m.dpl > 0 ? `${safeNumber(m.dpl, 0)} mdpl` : "-"}</td>
                    <td>{safeNumber(m.ph, 1)}</td>
                    <td>{safeNumber(m.n, 0)}</td>
                    <td>{safeNumber(m.p, 0)}</td>
                    <td>{safeNumber(m.k, 0)}</td>
                    <td>{safeNumber(m.ec, 0)}</td>
                    <td>{safeNumber(m.temp, 1)}°C</td>
                    <td>{safeNumber(m.hum, 1)}%</td>
                    <td>
                      <Link
                        href={`/detail/${encodeURIComponent(String(getMeasurementId(m) ?? ""))}`}
                        className="btn-table-detail"
                      >
                        🔍 Lihat Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <style jsx>{`
        .ns-bright-detail {
          min-height: 100vh;
          color: #0f172a;
          background:
            radial-gradient(circle at 8% 0%, rgba(16, 185, 129, 0.14), transparent 40%),
            radial-gradient(circle at 92% 6%, rgba(251, 146, 60, 0.14), transparent 38%),
            linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
        }

        .ns-detail-header {
          background: rgba(255, 255, 255, 0.9);
          border-bottom: 1px solid #e2e8f0;
          backdrop-filter: blur(10px);
        }

        .ns-detail-title {
          color: #0f172a;
          font-weight: 800;
        }

        .ns-detail-sub {
          color: #475569;
        }

        .ns-bright-detail :global(.card) {
          background: #ffffff;
          color: #0f172a;
          border: 1px solid #e2e8f0;
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
        }

        .ns-bright-detail :global(.section-title) {
          color: #0f172a;
        }

        .ns-bright-detail :global(.muted) {
          color: #64748b;
        }

        .bright-kpi {
          background: #ffffff !important;
          border: 1px solid #e2e8f0 !important;
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.04) !important;
        }

        .bright-kpi h3 {
          color: #475569;
        }

        .bright-kpi .value {
          color: #0f172a;
        }

        .header-actions {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
        }

        .print-button {
          background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
          color: #fff;
          font-weight: 600;
          border: 1px solid #0369a1;
          box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);
          transition: all 0.2s ease-in-out;
        }

        .print-button:hover {
          background: linear-gradient(135deg, #0369a1 0%, #075985 100%);
          box-shadow: 0 6px 16px rgba(2, 132, 199, 0.35);
          transform: translateY(-2px);
        }

        .btn-back {
          display: inline-flex;
          align-items: center;
          padding: 10px 18px;
          background: #ffffff;
          color: #1e293b;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          font-weight: 600;
          text-decoration: none;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
          transition: all 0.2s ease;
        }

        .btn-back:hover {
          background: #f1f5f9;
          border-color: #10b981;
          color: #047857;
          transform: translateY(-1px);
        }

        .unit {
          font-size: 0.8rem;
          color: #475569;
          margin-top: 5px;
        }

        .fertility-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 20px;
          border-radius: var(--radius);
        }

        .fertility-card h3 {
          color: #334155;
        }

        .fertility-icon {
          font-size: 2.5rem;
        }

        .ai-card {
          margin-bottom: 24px;
          padding: 24px;
          background: linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%) !important;
          border: 1px solid #bbf7d0 !important;
          border-radius: var(--radius);
        }

        .ai-heading {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 16px;
          margin-bottom: 20px;
        }

        .ai-badge {
          padding: 7px 12px;
          border-radius: 20px;
          color: #047857;
          background: #d1fae5;
          border: 1px solid #6ee7b7;
          font-size: 0.75rem;
          font-weight: 700;
          white-space: nowrap;
        }

        .analysis-options {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          margin-bottom: 16px;
        }

        .analysis-option {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 16px;
          background: #ffffff;
          border: 1.5px solid #cbd5e1;
          border-radius: 12px;
          cursor: pointer;
          color: #0f172a;
          text-align: left;
          box-shadow: 0 3px 10px rgba(15, 23, 42, 0.04);
          transition: all 0.22s ease;
        }

        .analysis-option:hover:not(:disabled) {
          border-color: #10b981;
          background: #ecfdf5;
          box-shadow: 0 6px 16px rgba(16, 185, 129, 0.16);
          transform: translateY(-2px);
        }

        .analysis-option-active {
          border-color: #059669;
          background: #d1fae5;
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
        }

        .option-icon {
          font-size: 1.6rem;
        }

        .option-content {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .option-content strong {
          font-size: 0.95rem;
          color: #0f172a;
        }

        .option-content small {
          color: #475569;
          font-size: 0.75rem;
        }

        .ai-loading {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 12px 0;
          color: #047857;
          font-weight: 600;
        }

        .spinner {
          width: 20px;
          height: 20px;
          border: 2.5px solid rgba(5, 150, 105, 0.25);
          border-top-color: #059669;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .ai-error {
          padding: 14px;
          color: #991b1b;
          background: #fef2f2;
          border: 1px solid #fca5a5;
          border-radius: 10px;
          margin-top: 10px;
        }

        .ai-result {
          margin-top: 16px;
        }

        .ai-result-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
          font-size: 0.9rem;
          color: #1e293b;
        }

        .copy-button {
          padding: 6px 14px;
          color: #065f46;
          background: #ecfdf5;
          border: 1px solid #6ee7b7;
          border-radius: 8px;
          cursor: pointer;
          font-size: 0.8rem;
          font-weight: 600;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
          transition: all 0.2s ease;
        }

        .copy-button:hover {
          background: #d1fae5;
          border-color: #34d399;
          color: #047857;
          transform: translateY(-1px);
        }

        .ai-response-box {
          padding: 20px;
          color: #0f172a;
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: var(--radius);
          font-size: 0.9rem;
          line-height: 1.7;
          box-shadow: inset 0 1px 4px rgba(15, 23, 42, 0.04);
        }

        .bright-note {
          background: #fffbeb !important;
          border: 1px solid #fde68a !important;
          color: #1e293b !important;
        }

        .bright-table {
          background: #ffffff !important;
          color: #1e293b !important;
        }

        :global(.bright-table th) {
          background: #f1f5f9 !important;
          color: #475569 !important;
          border-bottom: 1px solid #e2e8f0 !important;
        }

        :global(.bright-table td) {
          color: #1e293b !important;
          border-bottom: 1px solid #f1f5f9 !important;
        }

        .status-pill {
          display: inline-block;
          padding: 4px 10px;
          color: #fff;
          border-radius: 20px;
          font-size: 0.75rem;
          font-weight: 600;
        }

        /* 🌟 STYLING TOMBOL DETAIL DI TABEL RAW DATA */
        :global(.btn-table-detail) {
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 6px !important;
          padding: 8px 14px !important;
          background: linear-gradient(135deg, #059669 0%, #10b981 100%) !important;
          color: #ffffff !important;
          border-radius: 8px !important;
          font-size: 0.8rem !important;
          font-weight: 700 !important;
          text-decoration: none !important;
          box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25) !important;
          border: 1px solid #047857 !important;
          transition: all 0.2s ease-in-out !important;
          white-space: nowrap !important;
        }

        :global(.btn-table-detail:hover) {
          background: linear-gradient(135deg, #047857 0%, #059669 100%) !important;
          box-shadow: 0 6px 16px rgba(5, 150, 105, 0.35) !important;
          transform: translateY(-2px) !important;
          color: #ffffff !important;
          text-decoration: none !important;
        }

        .map-container {
          height: 350px;
          border-radius: var(--radius);
          overflow: hidden;
          border: 1px solid #e2e8f0;
        }

        .error-card {
          margin-bottom: 20px;
          background: #fff1f2 !important;
          border: 1px solid #fda4af !important;
          color: #9f1239 !important;
        }

        /* 🖨️ CSS CETAK: KOMPAK, PADAT, TANPA RUANG KOSONG, PAS 1 HALAMAN */
        @media print {
          @page {
            size: A4 portrait;
            margin: 6mm;
          }

          body {
            background: #ffffff !important;
            color: #000000 !important;
            font-size: 9.5pt !important;
            line-height: 1.25 !important;
            -webkit-print-color-adjust: exact;
          }

          .header-actions,
          .analysis-options,
          .ai-badge,
          .copy-button,
          .retry-button,
          .regenerate-button,
          .btn-table-detail,
          .print-hide-section,
          button {
            display: none !important;
          }

          .grid-container {
            max-width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            display: block !important;
          }

          .header {
            margin-bottom: 6px !important;
            padding-bottom: 4px !important;
            border-bottom: 1.5px solid #000 !important;
          }

          .header-title__main {
            font-size: 1.1rem !important;
            color: #000 !important;
            font-weight: bold;
          }

          .header-title__sub {
            font-size: 0.8rem !important;
            color: #444 !important;
          }

          .kpi-grid {
            display: grid !important;
            grid-template-columns: repeat(5, 1fr) !important;
            gap: 4px !important;
            margin-bottom: 6px !important;
          }

          .kpi-card {
            padding: 4px 6px !important;
            margin-bottom: 0 !important;
            background: #fdfdfd !important;
            border: 1px solid #999 !important;
            border-radius: 4px !important;
            text-align: center;
          }

          .kpi-card .kpi-icon {
            display: none !important;
          }

          .kpi-card h3 {
            font-size: 0.65rem !important;
            color: #333 !important;
            margin: 0 0 2px 0 !important;
          }

          .kpi-card .value {
            font-size: 0.95rem !important;
            font-weight: bold;
            color: #000 !important;
          }

          .fertility-card {
            grid-column: span 5 !important;
            display: flex !important;
            flex-direction: row !important;
            justify-content: space-between;
            align-items: center;
            padding: 6px 10px !important;
          }

          .fertility-card .fertility-icon {
            display: block !important;
            font-size: 1.2rem !important;
          }

          .fertility-card .unit {
            display: none !important;
          }

          .card, .ai-card, .criteria-card {
            background: #ffffff !important;
            border: 1px solid #999 !important;
            box-shadow: none !important;
            color: #000000 !important;
            margin-bottom: 6px !important;
            padding: 6px 8px !important;
            break-inside: avoid;
            border-radius: 4px !important;
          }

          .section-title {
            font-size: 0.85rem !important;
            margin-bottom: 4px !important;
            color: #000 !important;
            border-bottom: 1px solid #eee;
            padding-bottom: 2px;
          }

          .ai-response-box {
            color: #000 !important;
            background: #fafafa !important;
            border: 1px solid #ccc !important;
            padding: 6px 8px !important;
            font-size: 0.75rem !important;
            line-height: 1.35 !important;
            max-height: none !important;
          }

          .ai-response-box :global(p) {
            margin: 3px 0 !important;
          }

          .ai-response-box :global(ul),
          .ai-response-box :global(ol) {
            margin: 3px 0 3px 15px !important;
            padding-left: 0 !important;
          }

          .ai-response-box :global(li) {
            margin: 2px 0 !important;
          }

          table {
            font-size: 0.7rem !important;
            width: 100% !important;
            border-collapse: collapse !important;
          }

          th, td {
            padding: 3px 5px !important;
            border: 1px solid #bbb !important;
            color: #000 !important;
          }

          th {
            background: #eee !important;
          }

          .status-pill {
            padding: 1px 6px !important;
            font-size: 0.65rem !important;
            border: 1px solid #666;
            color: #000 !important;
            background: #f0f0f0 !important;
          }

          .ai-response-box :global(h1),
          .ai-response-box :global(h2),
          .ai-response-box :global(h3),
          .ai-response-box :global(strong),
          .value, h2, h3 {
            color: #000 !important;
          }
        }
      `}</style>
    </div>
  );
}