"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/employees", label: "Employees" },
  { href: "/dashboard/payroll", label: "Payroll" },
  { href: "/dashboard/time", label: "Time" },
  { href: "/dashboard/remittances", label: "Remittances" },
  { href: "/dashboard/reports", label: "Reports" },
  { href: "/dashboard/settings", label: "Settings" },
];

/** Client component only so the active tab can highlight -- everything else on this layout stays server-rendered. */
export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="app-nav">
      {LINKS.map((link) => {
        const isActive = link.href === "/dashboard" ? pathname === link.href : pathname.startsWith(link.href);
        return (
          <Link key={link.href} href={link.href} className={isActive ? "active" : undefined}>
            {link.label}
          </Link>
        );
      })}
      <button
        onClick={() => window.dispatchEvent(new CustomEvent('support:open'))}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          fontSize: 'inherit', fontFamily: 'inherit',
          color: 'var(--gold-strong)', fontWeight: 600, padding: '0 4px',
          opacity: 0.85,
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.opacity = '1'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.opacity = '0.85'; }}
        title="Chat with Payroll assistant"
      >
        Payroll assistant
      </button>
    </nav>
  );
}
