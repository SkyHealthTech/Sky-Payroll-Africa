"use client";

import { useTransition } from "react";

export function DeleteDraftButton({ action }: { action: () => Promise<void> }) {
  const [pending, startTransition] = useTransition();

  function handleClick() {
    if (!confirm("Delete this draft pay run? The dates and any calculated lines will be permanently removed.")) return;
    startTransition(async () => {
      await action();
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      style={{
        marginLeft: 16,
        background: "none",
        border: "1px solid #EF4444",
        color: pending ? "#9CA3AF" : "#EF4444",
        borderRadius: 6,
        padding: "3px 12px",
        fontSize: "0.78rem",
        fontWeight: 600,
        cursor: pending ? "not-allowed" : "pointer",
        fontFamily: "inherit",
        borderColor: pending ? "#D1D5DB" : "#EF4444",
      }}
    >
      {pending ? "Deleting…" : "Cancel & delete draft"}
    </button>
  );
}
