"use client";

import { useState } from "react";

export function LinkAccountForm({ employeeId }: { employeeId: string }) {
  const [email, setEmail]     = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError]     = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true); setError(""); setMessage("");

    const res = await fetch("/api/employees/link-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employee_id: employeeId, email: email.trim() }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) { setError(data.error ?? "Failed to link account."); return; }
    setMessage(`✓ Account linked. ${email} can now clock in from the Time page.`);
    setEmail("");
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <label style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ink-soft)", display: "block", marginBottom: 6 }}>
          Employee's Sky Payroll email
        </label>
        <input
          type="email" required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jane@example.ca"
          style={{
            width: "100%", padding: "9px 12px",
            borderRadius: "var(--radius)", border: "1px solid var(--line-strong)",
            background: "var(--paper)", color: "var(--ink)", fontSize: "0.88rem",
            boxSizing: "border-box",
          }}
        />
      </div>
      <button type="submit" disabled={loading || !email.trim()} className="btn-primary"
        style={{ padding: "9px 20px", flexShrink: 0 }}>
        {loading ? "Linking…" : "Link account"}
      </button>
      {message && <p style={{ width: "100%", margin: 0, color: "var(--success)", fontSize: "0.85rem" }}>{message}</p>}
      {error   && <p style={{ width: "100%", margin: 0, color: "var(--critical)", fontSize: "0.85rem" }}>{error}</p>}
    </form>
  );
}
