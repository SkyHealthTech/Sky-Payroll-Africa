"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function UnlinkAccountForm({ employeeId }: { employeeId: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const router = useRouter();

  async function handleUnlink() {
    if (!confirmed) {
      setConfirmed(true);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/employees/unlink-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employee_id: employeeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to unlink");
      router.refresh();
    } catch (err: any) {
      setError(err.message);
      setConfirmed(false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
      {error && (
        <p style={{ color: "var(--error, #c00)", fontSize: "0.85rem", margin: 0 }}>{error}</p>
      )}
      {confirmed ? (
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: "0.85rem", color: "var(--ink-soft)" }}>
            Are you sure? This will remove the account link so you can re-link the correct one.
          </span>
          <button
            onClick={handleUnlink}
            disabled={loading}
            style={{
              padding: "5px 14px",
              background: "var(--critical)",
              color: "#fff",
              border: "none",
              borderRadius: "var(--radius)",
              fontSize: "0.82rem",
              fontWeight: 700,
              cursor: loading ? "default" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {loading ? "Unlinking…" : "Yes, unlink"}
          </button>
          <button
            onClick={() => setConfirmed(false)}
            style={{
              padding: "5px 12px",
              background: "none",
              border: "1px solid var(--line)",
              borderRadius: "var(--radius)",
              fontSize: "0.82rem",
              cursor: "pointer",
              color: "var(--ink-soft)",
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={handleUnlink}
          style={{
            padding: "6px 16px",
            background: "var(--paper-sunken)",
            border: "1px solid var(--line)",
            borderRadius: "var(--radius)",
            fontSize: "0.82rem",
            fontWeight: 600,
            color: "var(--critical)",
            cursor: "pointer",
            alignSelf: "flex-start",
          }}
        >
          Unlink account
        </button>
      )}
    </div>
  );
}
