"use client";

import { useState, useEffect } from "react";

type Props = {
  employeeId: string;
  employeeName: string;
  openEntryId: string | null;
  openEntrySince: string | null;
  geoFenceEnabled: boolean;
  geoFenceRadius: number;
};

function formatElapsed(since: string): string {
  const secs = Math.floor((Date.now() - new Date(since).getTime()) / 1000);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h > 0 ? `${h}h` : null, `${m.toString().padStart(2, "0")}m`, `${s.toString().padStart(2, "0")}s`]
    .filter(Boolean).join(" ");
}

/** Request device geolocation. Returns coordinates or throws a human-readable message. */
async function getPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject("Your browser doesn't support geolocation.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        if (err.code === 1) reject("Location permission denied — please allow location access in your browser settings.");
        else if (err.code === 2) reject("Location unavailable — make sure GPS / location services are on.");
        else reject("Location timed out — try again.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30_000 }
    );
  });
}

export function ClockWidget({
  employeeId, employeeName, openEntryId, openEntrySince,
  geoFenceEnabled, geoFenceRadius,
}: Props) {
  const [elapsed, setElapsed] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [geoStatus, setGeoStatus] = useState<"idle" | "locating" | "ok" | "err">("idle");
  const [notes, setNotes] = useState("");
  const [breakMins, setBreakMins] = useState(0);

  // Start the timer on mount, never during SSR — the server and browser
  // would otherwise render different elapsed seconds and break hydration.
  useEffect(() => {
    if (!openEntrySince) { setElapsed(""); return; }
    setElapsed(formatElapsed(openEntrySince));
    const id = setInterval(() => setElapsed(formatElapsed(openEntrySince)), 1000);
    return () => clearInterval(id);
  }, [openEntrySince]);

  async function doClockIn() {
    setLoading(true); setError("");
    let coords: { lat: number; lng: number } | null = null;

    if (geoFenceEnabled) {
      setGeoStatus("locating");
      try {
        coords = await getPosition();
        setGeoStatus("ok");
      } catch (msg) {
        setError(String(msg));
        setGeoStatus("err");
        setLoading(false);
        return;
      }
    }

    try {
      const res = await fetch("/api/time/clock-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: employeeId,
          notes,
          lat: coords?.lat,
          lng: coords?.lng,
        }),
      });
      if (!res.ok) {
        let msg = "Failed to clock in.";
        try { const d = await res.json(); msg = d.error ?? msg; } catch { /* non-JSON response */ }
        setError(msg);
        setGeoStatus("idle");
        setLoading(false);
        return;
      }
      window.location.reload();
    } catch (err) {
      setError("Network error — please try again.");
      setGeoStatus("idle");
      setLoading(false);
    }
  }

  async function doClockOut() {
    if (!openEntryId) return;
    setLoading(true); setError("");
    let coords: { lat: number; lng: number } | null = null;

    if (geoFenceEnabled) {
      setGeoStatus("locating");
      try {
        coords = await getPosition();
        setGeoStatus("ok");
      } catch (msg) {
        setError(String(msg));
        setGeoStatus("err");
        setLoading(false);
        return;
      }
    }

    try {
      const res = await fetch("/api/time/clock-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_id: openEntryId,
          break_minutes: breakMins,
          notes,
          lat: coords?.lat,
          lng: coords?.lng,
        }),
      });
      if (!res.ok) {
        let msg = "Failed to clock out.";
        try { const d = await res.json(); msg = d.error ?? msg; } catch { /* non-JSON response */ }
        setError(msg);
        setGeoStatus("idle");
        setLoading(false);
        return;
      }
      window.location.reload();
    } catch (err) {
      setError("Network error — please try again.");
      setGeoStatus("idle");
      setLoading(false);
    }
  }

  const isClockedIn = !!openEntrySince;

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>Your time clock</h3>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: "0.82rem", color: "var(--ink-faint)" }}>{employeeName}</span>
          {geoFenceEnabled && (
            <span title={`Geofence active — must be within ${geoFenceRadius} m of clinic`} style={{
              fontSize: "0.72rem", padding: "2px 8px", borderRadius: 99,
              background: "var(--brand)", color: "#fff", fontWeight: 700, letterSpacing: "0.04em",
            }}>
              📍 {geoFenceRadius} m
            </span>
          )}
        </div>
      </div>
      <div className="panel-body">
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          gap: 20, padding: "24px 0",
        }}>
          {/* Status indicator */}
          <div style={{
            width: 120, height: 120, borderRadius: "50%",
            background: isClockedIn
              ? "linear-gradient(135deg, var(--brand, #7c5c3e) 0%, var(--gold, var(--gold)) 100%)"
              : "var(--paper-sunken)",
            border: isClockedIn ? "3px solid var(--gold, var(--gold))" : "2px dashed var(--line-strong)",
            boxShadow: isClockedIn ? "0 4px 18px rgba(201,151,58,0.35)" : "none",
            display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 4,
            transition: "all 0.35s ease",
          }}>
            <span style={{ fontSize: "2rem" }}>{isClockedIn ? "⏱" : "🕐"}</span>
            {isClockedIn && elapsed && (
              <span style={{ fontSize: "0.72rem", color: "#fff", fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                {elapsed}
              </span>
            )}
          </div>

          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
              {isClockedIn ? "You are clocked in" : "You are clocked out"}
            </div>
            {openEntrySince && (
              <div style={{ fontSize: "0.82rem", color: "var(--ink-faint)", marginTop: 4 }}>
                Since {new Date(openEntrySince).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", hour12: true })}
              </div>
            )}
          </div>

          {/* Geo status message */}
          {geoFenceEnabled && geoStatus === "locating" && (
            <p style={{ fontSize: "0.85rem", color: "var(--ink-faint)", margin: 0 }}>
              📍 Getting your location…
            </p>
          )}
          {geoFenceEnabled && geoStatus === "ok" && (
            <p style={{ fontSize: "0.85rem", color: "var(--success)", margin: 0 }}>
              ✓ Location verified
            </p>
          )}

          {/* Notes */}
          <div style={{ width: "100%", maxWidth: 360 }}>
            <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isClockedIn ? "e.g. Lunch break taken" : "e.g. Morning shift"}
              style={{
                width: "100%", padding: "9px 12px",
                borderRadius: "var(--radius)", border: "1px solid var(--line-strong)",
                background: "var(--paper)", color: "var(--ink)", fontSize: "0.88rem",
                boxSizing: "border-box",
              }}
            />
          </div>

          {/* Break deduction (clock-out only) */}
          {isClockedIn && (
            <div style={{ width: "100%", maxWidth: 360 }}>
              <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
                Break deduction (minutes)
              </label>
              <input
                type="number" min={0} max={480}
                value={breakMins}
                onChange={(e) => setBreakMins(Number(e.target.value))}
                style={{
                  width: "100%", padding: "9px 12px",
                  borderRadius: "var(--radius)", border: "1px solid var(--line-strong)",
                  background: "var(--paper)", color: "var(--ink)", fontSize: "0.88rem",
                  boxSizing: "border-box",
                }}
              />
            </div>
          )}

          {error && (
            <p style={{ color: "var(--critical)", fontSize: "0.85rem", margin: 0, maxWidth: 360, textAlign: "center" }}>
              {error}
            </p>
          )}

          {/* Action button */}
          <button
            onClick={isClockedIn ? doClockOut : doClockIn}
            disabled={loading}
            className="btn-primary"
            style={{
              padding: "13px 48px", fontSize: "1rem",
              background: isClockedIn
                ? "var(--critical)"
                : "linear-gradient(135deg, var(--brand) 0%, var(--gold) 100%)",
              minWidth: 220,
            }}
          >
            {loading
              ? (geoStatus === "locating"
                  ? "📍 Locating…"
                  : isClockedIn ? "Clocking out…" : "Clocking in…")
              : (isClockedIn ? "🛑 Clock out" : "▶ Clock in")}
          </button>

          {geoFenceEnabled && (
            <p style={{ fontSize: "0.78rem", color: "var(--ink-faint)", margin: 0, textAlign: "center" }}>
              Location is required within {geoFenceRadius} m of your clinic to clock in or out.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
