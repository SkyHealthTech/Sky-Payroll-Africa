"use client";

import { useRouter } from "next/navigation";

interface Props {
  active: "signin" | "signup";
  next?: string;
}

export function AuthTabSwitcher({ active, next }: Props) {
  const router = useRouter();

  function go(tab: "signin" | "signup") {
    const base = tab === "signin" ? "/login" : "/signup";
    router.push(next ? `${base}?next=${encodeURIComponent(next)}` : base);
  }

  return (
    <div
      role="tablist"
      aria-label="Authentication mode"
      style={{
        display: "flex",
        background: "var(--brand-soft)",
        borderRadius: "0.625rem",
        padding: "3px",
        marginBottom: "1.25rem",
        gap: 0,
      }}
    >
      {(["signin", "signup"] as const).map((tab) => (
        <button
          key={tab}
          role="tab"
          aria-selected={active === tab}
          type="button"
          onClick={() => go(tab)}
          style={{
            flex: 1,
            fontSize: "0.82rem",
            fontWeight: 600,
            padding: "0.45rem 0",
            borderRadius: "0.45rem",
            border: "none",
            cursor: "pointer",
            transition: "all 0.15s ease",
            lineHeight: 1.4,
            ...(active === tab
              ? {
                  background: "var(--paper-raised)",
                  color: "var(--brand)",
                  boxShadow: "0 1px 3px rgba(138,75,38,0.18)",
                }
              : {
                  background: "transparent",
                  color: "var(--ink-soft)",
                }),
          }}
        >
          {tab === "signin" ? "Sign in" : "Create account"}
        </button>
      ))}
    </div>
  );
}
