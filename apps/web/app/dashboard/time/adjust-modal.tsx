"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface AdjustModalProps {
  entryId: string;
  employeeName: string;
  currentMinutes: number | null;
  recordedMinutes: number | null;
}

function fmtMinutes(mins: number | null): string {
  if (mins == null || mins <= 0) return "0h 0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export function AdjustButton({ entryId, employeeName, currentMinutes, recordedMinutes }: AdjustModalProps) {
  const [open, setOpen] = useState(false);
  const [adjHours, setAdjHours] = useState(() => {
    const mins = currentMinutes ?? recordedMinutes ?? 0;
    return String(Math.floor(mins / 60));
  });
  const [adjMins, setAdjMins] = useState(() => {
    const mins = currentMinutes ?? recordedMinutes ?? 0;
    return String(mins % 60);
  });
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  function openModal() {
    const mins = currentMinutes ?? recordedMinutes ?? 0;
    setAdjHours(String(Math.floor(mins / 60)));
    setAdjMins(String(mins % 60));
    setNote("");
    setError("");
    setOpen(true);
  }

  async function handleSave() {
    const h = parseInt(adjHours, 10) || 0;
    const m = parseInt(adjMins, 10) || 0;
    const totalMins = h * 60 + m;

    if (!note.trim()) {
      setError("Please provide a note explaining the adjustment.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/time/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_id: entryId,
          adjusted_minutes: totalMins,
          adjustment_note: note.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Adjustment failed.");
      setOpen(false);
      router.refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        style={{
          padding: "4px 12px",
          fontSize: "0.78rem",
          fontWeight: 600,
          background: "var(--surface, #f5ede0)",
          border: "1px solid var(--line, #e8ddd0)",
          borderRadius: 6,
          cursor: "pointer",
          color: "var(--ink-soft, var(--ink-soft))",
          fontFamily: "inherit",
        }}
      >
        Adjust
      </button>

      {open && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 1000,
            background: "rgba(0,0,0,0.45)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => setOpen(false)}
        >
          <div
            style={{
              background: "var(--card, #fffdf8)",
              borderRadius: 14,
              padding: "28px 32px",
              width: "min(440px, 92vw)",
              boxShadow: "0 8px 40px rgba(0,0,0,0.18)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, fontSize: "1.05rem", marginBottom: 4 }}>
              Adjust time entry
            </div>
            <div style={{ fontSize: "0.84rem", color: "var(--ink-soft, var(--ink-soft))", marginBottom: 20 }}>
              {employeeName} · Recorded: {fmtMinutes(recordedMinutes)}
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: 6, color: "var(--ink-soft)" }}>
                Adjusted duration
              </label>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={adjHours}
                    onChange={(e) => setAdjHours(e.target.value)}
                    style={{
                      width: 60, padding: "7px 10px",
                      border: "1px solid var(--line, #e8ddd0)",
                      borderRadius: 8, fontSize: "0.95rem",
                      fontFamily: "inherit",
                      background: "#fff",
                    }}
                  />
                  <span style={{ fontSize: "0.82rem", color: "var(--ink-soft)" }}>h</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={adjMins}
                    onChange={(e) => setAdjMins(e.target.value)}
                    style={{
                      width: 60, padding: "7px 10px",
                      border: "1px solid var(--line, #e8ddd0)",
                      borderRadius: 8, fontSize: "0.95rem",
                      fontFamily: "inherit",
                      background: "#fff",
                    }}
                  />
                  <span style={{ fontSize: "0.82rem", color: "var(--ink-soft)" }}>m</span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 600, marginBottom: 6, color: "var(--ink-soft)" }}>
                Reason for adjustment <span style={{ color: "var(--danger, var(--critical))" }}>*</span>
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Employee forgot to clock out — confirmed 4.5h shift via schedule"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                style={{
                  width: "100%", padding: "9px 12px",
                  border: "1px solid var(--line, #e8ddd0)",
                  borderRadius: 8, fontSize: "0.88rem",
                  fontFamily: "inherit", resize: "vertical",
                  background: "#fff",
                }}
              />
            </div>

            {error && (
              <div style={{ fontSize: "0.82rem", color: "var(--danger, var(--critical))", marginBottom: 14 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{
                  padding: "8px 18px", borderRadius: 8, border: "1px solid var(--line, #e8ddd0)",
                  background: "transparent", cursor: "pointer", fontFamily: "inherit",
                  fontSize: "0.88rem", fontWeight: 600, color: "var(--ink-soft)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="btn-primary"
                style={{ padding: "8px 20px", fontSize: "0.88rem" }}
              >
                {saving ? "Saving…" : "Save adjustment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
