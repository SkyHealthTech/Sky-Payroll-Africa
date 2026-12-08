"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ADMIN_LINKS = [
  { href: "/dashboard", label: "Home", icon: "home" },
  { href: "/dashboard/employees", label: "Team", icon: "users" },
  { href: "/dashboard/payroll", label: "Payroll", icon: "money" },
  { href: "/dashboard/time", label: "Time", icon: "clock" },
  { href: "/dashboard/settings", label: "More", icon: "grid" },
] as const;

const EMPLOYEE_LINKS = [
  { href: "/employee", label: "Home", icon: "home" },
  { href: "/employee/time", label: "Time", icon: "clock" },
  { href: "/employee/paystubs", label: "Paystubs", icon: "file" },
  { href: "/employee/td1", label: "TD1", icon: "check" },
] as const;

const ICONS: Record<string, React.ReactNode> = {
  home: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9.5 12 3l9 6.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />
    </svg>
  ),
  users: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9.5" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16.5 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  money: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  ),
  clock: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  ),
  grid: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  ),
  file: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6M8 13h8M8 17h5" />
    </svg>
  ),
  check: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6M8 15l2.5 2.5L16 12" />
    </svg>
  ),
};

function Dock({ links }: { links: readonly { href: string; label: string; icon: string }[] }) {
  const path = usePathname();
  return (
    <nav className="mobile-dock" aria-label="Mobile navigation">
      <div className="mobile-dock-track">
        {links.map(({ href, label, icon }) => {
          const active = href === "/dashboard" || href === "/employee"
            ? path === href
            : path.startsWith(href);
          return (
            <Link key={href} href={href} className={`dock-item${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
              <span className="dock-icon">{ICONS[icon]}</span>
              <span className="dock-label">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function AdminDock() {
  return <Dock links={ADMIN_LINKS} />;
}

export function EmployeeDock() {
  return <Dock links={EMPLOYEE_LINKS} />;
}
