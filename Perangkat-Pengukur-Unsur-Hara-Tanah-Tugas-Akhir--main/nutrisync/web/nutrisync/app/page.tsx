"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DashboardResponse, Measurement } from "@/lib/types";
import { getMeasurementId, safeNumber } from "@/lib/types";
import MeasurementMap from "@/components/MeasurementMap";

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
      timeStyle: "short",
    }).format(new Date(ts));
  } catch {
    return ts;
  }
}

function getTimeMs(m: Measurement): number {
  const ts = m.timestamp ?? m.created_at ?? null;
  return ts ? Date.parse(ts) : 0;
}

const avg = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((total, value) => total + value, 0) /
      values.length;

type DashboardRow = {
  type: "single" | "project";
  id: string;
  title: string;
  subtitle: string;
  timestamp: string | null;
  n: number | null;
  p: number | null;
  k: number | null;
  ph: number | null;
  location: { latitude: number; longitude: number } | null;
  location_name: string;
  count: number;
};

export default function DashboardPage() {
  const router = useRouter();
  const abortRef = useRef<AbortController | null>(null);

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [rawData, setRawData] = useState<Measurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("nutrisync_token");

    if (!token) {
      router.replace("/login");
      return;
    }

    setIsAuthenticated(true);
  }, [router]);

  async function load(isRefresh = false) {
    const token = localStorage.getItem("nutrisync_token");

    if (!token) {
      router.replace("/login");
      return;
    }

    abortRef.current?.abort();

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setLoadError("");

      const res = await fetch(
        `${resolveApiBase()}/api/measurements`,
        {
          method: "GET",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        }
      );

      if (res.status === 401) {
        localStorage.removeItem("nutrisync_token");
        localStorage.removeItem("nutrisync_user");
        router.replace("/login");
        return;
      }

      if (!res.ok) {
        const message = await res.text().catch(() => "");
        throw new Error(
          `Gagal mengambil data (${res.status})${message ? `: ${message}` : ""}`
        );
      }

      const json: unknown = await res.json();
      let items: Measurement[] = [];

      if (Array.isArray(json)) {
        items = json as Measurement[];
      } else if (json && typeof json === "object") {
        const obj = json as DashboardResponse & {
          measurements?: Measurement[];
          data_list?: Measurement[];
        };

        if (Array.isArray(obj.dataList)) {
          items = obj.dataList;
        } else if (Array.isArray(obj.data_list)) {
          items = obj.data_list;
        } else if (Array.isArray(obj.measurements)) {
          items = obj.measurements;
        }
      }

      setRawData(items);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }

      console.error("Dashboard gagal memuat data:", error);

      setLoadError(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat memuat data."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (isAuthenticated) {
      void load();
    }

    return () => {
      abortRef.current?.abort();
    };
  }, [isAuthenticated]);

  function handleLogout() {
    abortRef.current?.abort();
    localStorage.removeItem("nutrisync_token");
    localStorage.removeItem("nutrisync_user");
    router.replace("/login");
  }

  const tableData = useMemo<DashboardRow[]>(() => {
    const groups: Record<string, Measurement[]> = {};
    const singles: Measurement[] = [];

    for (const measurement of rawData) {
      const projectName = measurement.project_name?.trim();

      if (projectName) {
        if (!groups[projectName]) {
          groups[projectName] = [];
        }

        groups[projectName].push(measurement);
      } else {
        singles.push(measurement);
      }
    }

    const rows: DashboardRow[] = [];

    for (const measurement of singles) {
      const latitude = measurement.location?.latitude;
      const longitude = measurement.location?.longitude;

      const hasLocation =
        typeof latitude === "number" &&
        typeof longitude === "number" &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude);

      rows.push({
        type: "single",
        id: getMeasurementId(measurement),
        title: measurement.user || "User Tanpa Nama",
        subtitle: "Individual",
        timestamp: measurement.timestamp || null,
        n: measurement.n ?? null,
        p: measurement.p ?? null,
        k: measurement.k ?? null,
        ph: measurement.ph ?? null,
        location: hasLocation
          ? { latitude: latitude!, longitude: longitude! }
          : null,
        location_name: measurement.location_name || "-",
        count: 1,
      });
    }

    for (const [name, measurements] of Object.entries(groups)) {
      const sorted = [...measurements].sort(
        (a, b) => getTimeMs(b) - getTimeMs(a)
      );

      const latest = sorted[0];

      const avgN = avg(
        measurements
          .map((item) => item.n)
          .filter((value): value is number => value != null)
      );

      const avgP = avg(
        measurements
          .map((item) => item.p)
          .filter((value): value is number => value != null)
      );

      const avgK = avg(
        measurements
          .map((item) => item.k)
          .filter((value): value is number => value != null)
      );

      const avgPh = avg(
        measurements
          .map((item) => item.ph)
          .filter((value): value is number => value != null)
      );

      const locations = measurements.filter(
        (item) =>
          typeof item.location?.latitude === "number" &&
          typeof item.location?.longitude === "number" &&
          Number.isFinite(item.location.latitude) &&
          Number.isFinite(item.location.longitude)
      );

      let averageLocation: {
        latitude: number;
        longitude: number;
      } | null = null;

      if (locations.length > 0) {
        averageLocation = {
          latitude:
            locations.reduce(
              (sum, item) => sum + item.location!.latitude!,
              0
            ) / locations.length,
          longitude:
            locations.reduce(
              (sum, item) => sum + item.location!.longitude!,
              0
            ) / locations.length,
        };
      }

      rows.push({
        type: "project",
        id: name,
        title: name,
        subtitle: `Projek (${measurements.length} Data)`,
        timestamp: latest?.timestamp || null,
        n: avgN,
        p: avgP,
        k: avgK,
        ph: avgPh,
        location: averageLocation,
        location_name: latest?.location_name || "Beragam",
        count: measurements.length,
      });
    }

    return rows.sort((a, b) => {
      const timeA = a.timestamp ? Date.parse(a.timestamp) : 0;
      const timeB = b.timestamp ? Date.parse(b.timestamp) : 0;
      return timeB - timeA;
    });
  }, [rawData]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return tableData;

    return tableData.filter(
      (row) =>
        row.title.toLowerCase().includes(query) ||
        row.location_name.toLowerCase().includes(query)
    );
  }, [tableData, search]);

  const mapPoints = useMemo(() => {
    return filtered
      .filter((row) => row.location !== null)
      .map(
        (row) =>
          ({
            id: row.id,
            user:
              row.type === "project"
                ? `Projek: ${row.title}`
                : row.title,
            location_name: row.location_name,
            timestamp: row.timestamp,
            n: row.n,
            p: row.p,
            k: row.k,
            ph: row.ph,
            location: row.location,
            note:
              row.type === "project"
                ? "Titik tengah (rata-rata)"
                : undefined,
            isProject: row.type === "project",
          }) as Measurement & { isProject?: boolean }
      );
  }, [filtered]);

  if (!isAuthenticated || loading) {
    return (
      <div className="ns-bright-page min-h-screen flex items-center justify-center">
        <div className="loading-state">
          Memuat data dashboard...
        </div>
      </div>
    );
  }

  const activeProjectCount = tableData.filter(
    (row) => row.type === "project"
  ).length;

  return (
    <div className="grid-container ns-bright-page">
      <header className="header ns-bright-header">
        <div className="header-title">
          <div className="header-title__main ns-bright-title">
            Dashboard Monitoring
          </div>
          <div className="header-title__sub ns-bright-sub">
            Ringkasan Projek &amp; Data Individual
          </div>
        </div>

        <div className="header-actions">
          <button
            className="btn refresh-btn"
            onClick={() => void load(true)}
            disabled={refreshing}
          >
            {refreshing ? "Memuat..." : "⟳ Refresh"}
          </button>

          <button
            className="btn logout-btn"
            onClick={handleLogout}
          >
            Keluar (Logout)
          </button>
        </div>
      </header>

      <main className="main-content">
        <div className="container dashboard-stack">
          {loadError && (
            <section className="card error-card" role="alert">
              <strong>Gagal memuat data dashboard</strong>
              <p>{loadError}</p>
              <button className="btn" onClick={() => void load(true)}>
                Coba Lagi
              </button>
            </section>
          )}

          <div className="kpi-grid kpi-grid--enhanced">
            <div className="kpi-card kpi-card--enhanced kpi-card--mint">
              <div className="kpi-icon kpi-icon--mint">📊</div>
              <div className="kpi-text">
                <h3>Total Item</h3>
                <div className="value tabular-num">{tableData.length}</div>
              </div>
              <span className="kpi-pill kpi-pill--mint">Semua Entri</span>
            </div>

            <div className="kpi-card kpi-card--enhanced kpi-card--sun">
              <div className="kpi-icon kpi-icon--sun">📁</div>
              <div className="kpi-text">
                <h3>Projek Aktif</h3>
                <div className="value tabular-num">{activeProjectCount}</div>
              </div>
              <span className="kpi-pill kpi-pill--sun">Tergrup</span>
            </div>
          </div>

          <section className="card card--pad section-card">
            <div className="section-head">
              <h2 className="section-title">🗺️ Peta Sebaran</h2>
              <span className="section-badge tabular-num">
                {mapPoints.length} Titik Lokasi
              </span>
            </div>

            {mapPoints.length > 0 ? (
              <div className="map-container">
                <MeasurementMap points={mapPoints} />
              </div>
            ) : (
              <p className="muted">
                Belum ada data pengukuran dengan koordinat lokasi.
              </p>
            )}
          </section>

          <section className="card card--pad section-card">
            <div className="filter-row">
              <input
                type="search"
                className="search-input"
                placeholder="Cari projek atau lokasi..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search.trim() && (
                <span className="filter-count tabular-num">
                  {filtered.length} hasil
                </span>
              )}
            </div>

            <div className="table-scroll">
              <table className="dark-table">
                <thead>
                  <tr>
                    <th>Nama / Projek</th>
                    <th>Tipe</th>
                    <th>Waktu Terbaru</th>
                    <th className="num-col">pH</th>
                    <th className="num-col">N (mg/kg)</th>
                    <th className="num-col">P (mg/kg)</th>
                    <th className="num-col">K (mg/kg)</th>
                    <th className="action-col">Aksi</th>
                  </tr>
                </thead>

                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center empty-cell">
                        Tidak ada data.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((row) => (
                      <tr
                        key={`${row.type}-${row.id}`}
                        className={
                          row.type === "project" ? "project-row" : "single-row"
                        }
                      >
                        <td className="name-cell">
                          <div className="row-title">
                            {row.type === "project" && (
                              <span className="project-icon">📁</span>
                            )}
                            <span>{row.title}</span>
                          </div>
                          <div className="row-subtitle">
                            {row.location_name}
                          </div>
                        </td>

                        <td>
                          {row.type === "project" ? (
                            <span className="badge-project">
                              PROJEK ({row.count})
                            </span>
                          ) : (
                            <span className="badge-single">
                              Individual
                            </span>
                          )}
                        </td>

                        <td className="time-cell">
                          {fmtTime(row.timestamp)}
                        </td>
                        <td className="num-col tabular-num">
                          {safeNumber(row.ph, 2)}
                        </td>
                        <td className="num-col tabular-num">
                          {safeNumber(row.n, 0)}
                        </td>
                        <td className="num-col tabular-num">
                          {safeNumber(row.p, 0)}
                        </td>
                        <td className="num-col tabular-num">
                          {safeNumber(row.k, 0)}
                        </td>

                        <td className="action-cell">
                          {row.type === "project" ? (
                            <Link
                              href={`/project/${encodeURIComponent(row.id)}`}
                              className="ns-action-btn ns-action-btn--project"
                            >
                              <span>Detail Proyek</span>
                              <span className="ns-action-btn__arrow" aria-hidden="true">
                                →
                              </span>
                            </Link>
                          ) : (
                            <Link
                              href={`/detail/${encodeURIComponent(row.id)}`}
                              className="ns-action-btn ns-action-btn--single"
                            >
                              <span>Detail</span>
                              <span className="ns-action-btn__arrow" aria-hidden="true">
                                →
                              </span>
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>

      <style jsx global>{`
        .ns-bright-page {
          min-height: 100vh;
          color: #0f172a;
          background:
            radial-gradient(circle at 8% 0%, rgba(16, 185, 129, 0.16), transparent 40%),
            radial-gradient(circle at 92% 6%, rgba(251, 146, 60, 0.16), transparent 38%),
            linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
        }

        .ns-bright-header {
          background: rgba(255, 255, 255, 0.88);
          border-bottom: 1px solid #e2e8f0;
          backdrop-filter: blur(12px);
        }

        .ns-bright-title {
          color: #0f172a;
          font-weight: 800;
        }

        .ns-bright-sub {
          color: #475569;
        }

        .ns-bright-page .card {
          background: #ffffff;
          color: #0f172a;
          border: 1px solid #e2e8f0;
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
        }

        .ns-bright-page .section-title {
          color: #0f172a;
        }

        .ns-bright-page .muted {
          color: #64748b;
        }

        .ns-action-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 14px;
          border-radius: 999px;
          font-size: 0.76rem;
          font-weight: 700;
          line-height: 1.2;
          text-decoration: none;
          white-space: nowrap;
          cursor: pointer;
          transition: transform 0.16s ease, box-shadow 0.18s ease, background 0.18s ease, border-color 0.18s ease, color 0.18s ease;
        }

        .ns-action-btn:hover .ns-action-btn__arrow {
          transform: translateX(3px);
        }

        .ns-action-btn__arrow {
          display: inline-block;
          transition: transform 0.16s ease;
        }

        .ns-action-btn--project {
          background: linear-gradient(135deg, #059669 0%, #10b981 100%);
          border: 1px solid #047857;
          color: #ffffff;
          box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
        }

        .ns-action-btn--project:hover {
          background: linear-gradient(135deg, #047857 0%, #059669 100%);
          color: #ffffff;
          box-shadow: 0 6px 16px rgba(5, 150, 105, 0.35);
          transform: translateY(-1px);
        }

        .ns-action-btn--single {
          background: #fff7ed;
          border: 1px solid #fdba74;
          color: #c2410c;
        }

        .ns-action-btn--single:hover {
          background: #ffedd5;
          border-color: #fb923c;
          color: #9a3412;
          transform: translateY(-1px);
        }
      `}</style>

      <style jsx>{`
        .dashboard-stack {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .tabular-num {
          font-variant-numeric: tabular-nums;
        }

        .header-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .refresh-btn {
          background: #ecfdf5;
          border: 1px solid #6ee7b7;
          color: #065f46;
          font-weight: 600;
          transition: transform 0.15s ease, background 0.2s ease, border-color 0.2s ease;
        }

        .refresh-btn:hover:not(:disabled) {
          background: #d1fae5;
          border-color: #34d399;
          transform: translateY(-1px);
        }

        .logout-btn {
          background: #fff1f2;
          border: 1px solid #fda4af;
          color: #be123c;
          font-weight: 600;
          transition: all 0.2s ease;
        }

        .logout-btn:hover {
          background: #e11d48;
          border-color: #e11d48;
          color: #ffffff;
        }

        .kpi-grid--enhanced {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }

        .kpi-card--enhanced {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 18px 20px;
          border-radius: 16px;
          transition: transform 0.2s ease, border-color 0.2s ease;
        }

        .kpi-card--enhanced h3 {
          color: #475569;
        }

        .kpi-card--enhanced .value {
          color: #0f172a;
        }

        .kpi-card--mint {
          background: linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%);
          border-color: #a7f3d0 !important;
        }

        .kpi-card--mint:hover {
          transform: translateY(-2px);
          border-color: #34d399 !important;
        }

        .kpi-card--sun {
          background: linear-gradient(135deg, #ffffff 0%, #fff7ed 100%);
          border-color: #fed7aa !important;
        }

        .kpi-card--sun:hover {
          transform: translateY(-2px);
          border-color: #fb923c !important;
        }

        .kpi-icon {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.3rem;
          flex-shrink: 0;
        }

        .kpi-icon--mint {
          background: #d1fae5;
          border: 1px solid #6ee7b7;
        }

        .kpi-icon--sun {
          background: #ffedd5;
          border: 1px solid #fdba74;
        }

        .kpi-text {
          flex: 1;
          min-width: 0;
        }

        .kpi-pill {
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 0.72rem;
          font-weight: 700;
          white-space: nowrap;
        }

        .kpi-pill--mint {
          color: #047857;
          background: #d1fae5;
          border: 1px solid #6ee7b7;
        }

        .kpi-pill--sun {
          color: #c2410c;
          background: #ffedd5;
          border: 1px solid #fdba74;
        }

        .section-card {
          border-radius: 18px;
        }

        .section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 14px;
        }

        .section-head :global(.section-title) {
          margin-bottom: 0;
        }

        .section-badge {
          font-size: 0.75rem;
          font-weight: 700;
          color: #0369a1;
          background: #e0f2fe;
          border: 1px solid #7dd3fc;
          padding: 4px 10px;
          border-radius: 999px;
          white-space: nowrap;
        }

        .filter-row {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 18px;
        }

        .search-input {
          flex: 1;
          width: 100%;
          padding: 12px 18px;
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 999px;
          color: #0f172a;
          font-size: 0.9rem;
          transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;
        }

        .search-input::placeholder {
          color: #94a3b8;
        }

        .search-input:focus {
          outline: none;
          background: #ffffff;
          border-color: #10b981;
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.18);
        }

        .filter-count {
          font-size: 0.78rem;
          font-weight: 600;
          color: #047857;
          white-space: nowrap;
          padding-right: 4px;
        }

        .map-container {
          height: 400px;
          border-radius: 14px;
          overflow: hidden;
          border: 1px solid #e2e8f0;
        }

        .table-scroll {
          width: 100%;
          overflow-x: auto;
          border-radius: 12px;
          border: 1px solid #e2e8f0;
        }

        .dark-table {
          width: 100%;
          border-collapse: separate;
          border-spacing: 0;
          min-width: 820px;
          background: #ffffff;
          color: #1e293b;
        }

        .dark-table th {
          text-align: left;
          padding: 13px 14px;
          background: #f1f5f9;
          color: #475569;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          font-weight: 700;
          white-space: nowrap;
          border-bottom: 1px solid #e2e8f0;
        }

        .dark-table td {
          padding: 14px 14px;
          border-bottom: 1px solid #f1f5f9;
          vertical-align: middle;
          color: #1e293b;
        }

        .dark-table tbody tr:last-child td {
          border-bottom: none;
        }

        .single-row {
          background: #ffffff;
          transition: background 0.15s ease;
        }

        .single-row:hover {
          background: #f8fafc;
        }

        .project-row {
          background: #f0fdf4;
          transition: background 0.15s ease;
        }

        .project-row:hover {
          background: #dcfce7;
        }

        .num-col {
          text-align: right;
        }

        .dark-table th.num-col {
          text-align: right;
        }

        .action-col,
        .action-cell {
          text-align: right;
          white-space: nowrap;
          padding-right: 16px;
        }

        .time-cell {
          white-space: nowrap;
          font-size: 0.86rem;
          color: #334155;
        }

        .empty-cell {
          padding: 28px 16px !important;
          color: #64748b;
        }

        .row-title {
          font-weight: 700;
          color: #0f172a;
          display: flex;
          align-items: center;
          gap: 7px;
        }

        .row-subtitle {
          font-size: 0.76rem;
          color: #64748b;
          margin-top: 4px;
        }

        .badge-project,
        .badge-single {
          display: inline-flex;
          align-items: center;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 0.7rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          white-space: nowrap;
        }

        .badge-project {
          background: #d1fae5;
          border: 1px solid #6ee7b7;
          color: #065f46;
        }

        .badge-single {
          background: #ffedd5;
          border: 1px solid #fdba74;
          color: #9a3412;
        }

        .loading-state {
          text-align: center;
          padding: 60px 20px;
          color: #475569;
          font-weight: 600;
        }

        .text-center {
          text-align: center;
        }

        .error-card {
          background: #fff1f2 !important;
          border: 1px solid #fda4af !important;
          color: #9f1239 !important;
          padding: 16px;
        }

        .error-card p {
          margin: 8px 0;
          overflow-wrap: anywhere;
        }

        @media (max-width: 768px) {
          .kpi-grid--enhanced {
            grid-template-columns: 1fr;
          }

          .dark-table th,
          .dark-table td {
            padding: 10px 8px;
            font-size: 0.8rem;
          }

          .map-container {
            height: 320px;
          }
        }
      `}</style>
    </div>
  );
}