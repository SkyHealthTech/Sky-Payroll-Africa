"use client";

import { useState, useTransition } from "react";
import { createClient } from "../../../lib/supabase/client";

export function PasswordChangeForm() {
  const [newPw, setNewPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);

    if (!newPw || newPw.length < 8) {
      setMsg({ ok: false, text: "Password must be at least 8 characters." });
      return;
    }
    if (newPw !== confirm) {
      setMsg({ ok: false, text: "Passwords don't match." });
      return;
    }

    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPw });
      if (error) {
        setMsg({ ok: false, text: error.message });
      } else {
        setMsg({ ok: true, text: "Password updated successfully." });
        setNewPw("");
        setConfirm("");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 380 }}>
      <div style={{ marginBottom: 14 }}>
        <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: 6, color: "var(--ink-soft)" }}>
          New password
        </label>
        <input
          type="password"
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          placeholder="At least 8 characters"
          autoComplete="new-password"
          style={{ width: "100%" }}
        />
      </div>
      <div style={{ marginBottom: 18 }}>
        <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: 6, color: "var(--ink-soft)" }}>
          Confirm new password
        </label>
        <input
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Same password again"
          autoComplete="new-password"
          style={{ width: "100%" }}
        />
      </div>

      {msg && (
        <p
          style={{
            marginBottom: 14,
            fontSize: "0.88rem",
            color: msg.ok ? "var(--success, var(--success))" : "var(--error, var(--critical))",
            fontWeight: 600,
          }}
        >
          {msg.ok ? "✓ " : "⚠ "}
          {msg.text}
        </p>
      )}

      <button type="submit" disabled={isPending} className="btn-primary" style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
        {isPending ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
