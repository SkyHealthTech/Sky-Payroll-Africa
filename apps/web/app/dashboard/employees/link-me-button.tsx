"use client";

import { useTransition, useState } from "react";
import { linkMyAccount } from "../../../lib/actions/employees";

/**
 * Subtle "This is me" link — shows as a small muted dot/badge that the
 * employer can click to link their own login to an employee record.
 * Hidden once linked (shows a faint "You" indicator instead).
 */
export function LinkMeButton({ employeeId }: { employeeId: string }) {
  const [isPending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function handleClick() {
    startTransition(async () => {
      const result = await linkMyAccount(employeeId);
      if (result?.error) {
        setErr(result.error);
      } else {
        setDone(true);
      }
    });
  }

  if (done) return (
    <span
      title="Linked to your account"
      style={{ fontSize: "0.72rem", color: "var(--success, var(--success))", fontWeight: 600, opacity: 0.7 }}
    >
      ✓ You
    </span>
  );

  if (err) return (
    <span style={{ fontSize: "0.72rem", color: "var(--error, var(--critical))" }} title={err}>⚠</span>
  );

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      title="Link this employee record to your account (enables your own time clock)"
      style={{
        background: "none",
        border: "1px dashed var(--line)",
        borderRadius: 6,
        padding: "2px 7px",
        fontSize: "0.72rem",
        color: "var(--ink-faint)",
        cursor: "pointer",
        lineHeight: 1.4,
      }}
    >
      {isPending ? "…" : "me?"}
    </button>
  );
}
