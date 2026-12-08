"use client";

import { usePathname, useRouter } from "next/navigation";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function MonthPicker({ currentMonth, currentYear }: { currentMonth: number | null; currentYear: number }) {
  const router = useRouter();
  const pathname = usePathname();

  function change(value: string) {
    const query = new URLSearchParams({ year: String(currentYear) });
    if (value) query.set("month", value);
    router.push(`${pathname}?${query.toString()}`);
  }

  return (
    <select
      value={currentMonth ?? ""}
      onChange={(e) => change(e.currentTarget.value)}
      aria-label="Filter by month"
      style={{
        fontSize: "0.85rem", fontWeight: 600, background: "var(--paper-raised)",
        border: "1px solid var(--line-strong)", borderRadius: 8, padding: "6px 28px 6px 12px",
        color: "var(--ink-body)", cursor: "pointer", appearance: "none",
        backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a4b26' stroke-width='2.5'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundRepeat: "no-repeat", backgroundPosition: "right 8px center", backgroundSize: "12px",
        flexShrink: 0,
      }}
    >
      <option value="">Full year</option>
      {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
    </select>
  );
}
