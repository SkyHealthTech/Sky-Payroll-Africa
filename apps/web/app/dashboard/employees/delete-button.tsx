"use client";

import { useTransition, useState } from "react";
import { deleteEmployee } from "../../../lib/actions/employees";

export function DeleteButton({ employeeId, employeeName }: { employeeId: string; employeeName: string }) {
  const [isPending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  function handleClick() {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    startTransition(async () => {
      const result = await deleteEmployee(employeeId);
      if (result?.error) {
        setErrMsg(result.error);
        setConfirm(false);
      }
    });
  }

  if (errMsg) {
    return (
      <span style={{ fontSize: "0.75rem", color: "var(--error, var(--critical))", maxWidth: 220, display: "inline-block" }}>
        {errMsg}{" "}
        <button type="button" onClick={() => setErrMsg(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", textDecoration: "underline", fontSize: "inherit", padding: 0 }}>
          OK
        </button>
      </span>
    );
  }

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="icon-btn"
        style={{ color: confirm ? "var(--error, var(--critical))" : undefined }}
      >
        {isPending ? "Deleting…" : confirm ? "Confirm delete?" : "Delete"}
      </button>
      {confirm && (
        <button
          type="button"
          onClick={() => setConfirm(false)}
          className="icon-btn"
          style={{ color: "var(--ink-soft)" }}
        >
          Cancel
        </button>
      )}
    </span>
  );
}
