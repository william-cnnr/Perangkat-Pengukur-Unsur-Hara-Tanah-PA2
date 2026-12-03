"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [currentMode, setCurrentMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [alert, setAlert] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const router = useRouter();

  const API_URL = "http://localhost:8080/api";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);

    const endpoint = currentMode === "login" ? `${API_URL}/login` : `${API_URL}/register`;

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Terjadi kesalahan pada server");
      }

      if (currentMode === "register") {
        setAlert({ message: data.message || "Registrasi berhasil! Silakan login.", type: "success" });
        setCurrentMode("login");
        setPassword("");
      } else {
        setAlert({ message: "Login berhasil! Mengalihkan...", type: "success" });
        localStorage.setItem("nutrisync_token", data.token);
        localStorage.setItem("nutrisync_user", data.username);
        
        setTimeout(() => router.push("/"), 1000);
      }
    } catch (err: any) {
      setAlert({ message: err.message, type: "error" });
    }
  };

  return (
    <div style={{
      minHeight: "100vh",
      backgroundColor: "#0F172A",
      color: "#FFFFFF",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "'Segoe UI', 'Inter', sans-serif",
      padding: "20px"
    }}>
      {/* Gambar / Ikon Saja */}
      <div style={{ textAlign: "center", marginBottom: "20px" }}>
        <div style={{
          width: "64px",
          height: "64px",
          backgroundColor: "rgba(16, 185, 129, 0.1)",
          border: "1px solid rgba(16, 185, 129, 0.2)",
          borderRadius: "20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "32px",
          margin: "0 auto 12px"
        }}>
          🌱
        </div>
        <p style={{ fontSize: "0.75rem", letterSpacing: "1px", color: "#94a3b8", textTransform: "uppercase", fontWeight: "600" }}>
          Sistem Informasi & Pemantauan Tanah
        </p>
      </div>

      {/* Card Form */}
      <div style={{
        width: "100%",
        maxWidth: "420px",
        backgroundColor: "#1E293B",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        borderRadius: "20px",
        padding: "32px",
        boxShadow: "0 20px 40px -15px rgba(0, 0, 0, 0.5)"
      }}>
        {/* Tab Toggle */}
        <div style={{
          display: "flex",
          backgroundColor: "rgba(0, 0, 0, 0.2)",
          padding: "4px",
          borderRadius: "12px",
          marginBottom: "24px",
          border: "1px solid rgba(255, 255, 255, 0.05)"
        }}>
          <button
            type="button"
            onClick={() => { setCurrentMode("login"); setAlert(null); }}
            style={{
              flex: 1,
              padding: "10px",
              textAlign: "center",
              fontSize: "0.85rem",
              fontWeight: "600",
              color: currentMode === "login" ? "#ffffff" : "#94a3b8",
              backgroundColor: currentMode === "login" ? "#10b981" : "transparent",
              border: "none",
              borderRadius: "8px",
              cursor: "pointer",
              transition: "0.2s"
            }}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => { setCurrentMode("register"); setAlert(null); }}
            style={{
              flex: 1,
              padding: "10px",
              textAlign: "center",
              fontSize: "0.85rem",
              fontWeight: "600",
              color: currentMode === "register" ? "#ffffff" : "#94a3b8",
              backgroundColor: currentMode === "register" ? "#10b981" : "transparent",
              border: "none",
              borderRadius: "8px",
              cursor: "pointer",
              transition: "0.2s"
            }}
          >
            Daftar
          </button>
        </div>

        {/* Notifikasi Alert */}
        {alert && (
          <div style={{
            padding: "12px 16px",
            borderRadius: "12px",
            fontSize: "0.85rem",
            marginBottom: "20px",
            backgroundColor: alert.type === "success" ? "rgba(16, 185, 129, 0.1)" : "rgba(239, 68, 68, 0.1)",
            border: `1px solid ${alert.type === "success" ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
            color: alert.type === "success" ? "#34d399" : "#f87171"
          }}>
            {alert.message}
          </div>
        )}

        {/* Form Input */}
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <label style={{ fontSize: "0.7rem", fontWeight: "700", letterSpacing: "0.5px", color: "#94a3b8", textTransform: "uppercase" }}>
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              placeholder="Masukkan username Anda"
              style={{
                width: "100%",
                padding: "12px 16px",
                backgroundColor: "rgba(15, 23, 42, 0.6)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: "12px",
                color: "white",
                fontSize: "0.9rem",
                outline: "none"
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <label style={{ fontSize: "0.7rem", fontWeight: "700", letterSpacing: "0.5px", color: "#94a3b8", textTransform: "uppercase" }}>
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="••••••••"
              style={{
                width: "100%",
                padding: "12px 16px",
                backgroundColor: "rgba(15, 23, 42, 0.6)",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: "12px",
                color: "white",
                fontSize: "0.9rem",
                outline: "none"
              }}
            />
          </div>

          <button
            type="submit"
            style={{
              width: "100%",
              marginTop: "8px",
              padding: "12px",
              backgroundColor: "#10b981",
              color: "white",
              border: "none",
              borderRadius: "40px",
              fontWeight: "600",
              cursor: "pointer",
              fontSize: "0.9rem",
              boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)"
            }}
          >
            {currentMode === "login" ? "Masuk ke Dashboard" : "Daftar Akun Baru"}
          </button>
        </form>
      </div>
    </div>
  );
}