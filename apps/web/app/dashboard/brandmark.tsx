"use client";
import { useRouter } from "next/navigation";

/**
 * Client-side brandmark button.
 * Using a client component (rather than a plain <Link>) means clicking it
 * always refreshes the dashboard even when the user is already on /dashboard —
 * a plain Next.js Link to the current route is a no-op.
 */
export function BrandmarkLink() {
  const router = useRouter();

  return (
    <button
      onClick={() => {
        router.push("/dashboard");
        router.refresh();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
      className="app-brandmark"
      style={{
        display: "flex", alignItems: "center", gap: 8,
        background: "none", border: "none", cursor: "pointer",
        color: "inherit", padding: 0,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icon-payroll-192.png"
        alt="Sky Payroll"
        width={28}
        height={28}
        style={{ borderRadius: 7, flexShrink: 0, display: "block", boxShadow: "0 1px 3px rgba(43,27,16,0.25)" }}
      />
      <span style={{ fontFamily: "var(--font-display)", fontWeight: 600 }}>Sky Payroll</span>
    </button>
  );
}
