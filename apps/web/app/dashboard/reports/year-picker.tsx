"use client";
import { useRouter, usePathname } from "next/navigation";

interface Props {
  currentYear: number;
}

export function YearPicker({ currentYear }: Props) {
  const router = useRouter();
  const pathname = usePathname();

  // Show the current year plus the 4 previous years in the selector
  const now = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => now - i);

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const y = e.currentTarget.value;
    router.push(`${pathname}?year=${y}`);
  }

  return (
    <select
      value={currentYear}
      onChange={handleChange}
      style={{
        fontSize: "0.85rem",
        fontWeight: 600,
        background: "var(--paper-raised)",
        border: "1px solid var(--line-strong)",
        borderRadius: 8,
        padding: "6px 28px 6px 12px",
        color: "var(--ink-body)",
        cursor: "pointer",
        appearance: "none",
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a4b26' stroke-width='2.5'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "right 8px center",
        flexShrink: 0,
      }}
      aria-label="Select year"
    >
      {years.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );
}
