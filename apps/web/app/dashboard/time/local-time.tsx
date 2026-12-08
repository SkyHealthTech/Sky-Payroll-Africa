"use client";

import { useEffect, useState } from "react";

/**
 * Renders an ISO timestamp in the user's local browser timezone.
 * The formatted value is produced after mount so the server (UTC) and the
 * browser (local time) never render different text during hydration.
 */
export function LocalTime({ iso, showDate = true }: { iso: string; showDate?: boolean }) {
  const [text, setText] = useState("");

  useEffect(() => {
    if (!iso) { setText("—"); return; }
    const d = new Date(iso);
    setText(
      showDate
        ? d.toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
        : d.toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", hour12: true }),
    );
  }, [iso, showDate]);

  return <>{text || "—"}</>;
}
