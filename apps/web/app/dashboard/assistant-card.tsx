"use client";

export function AssistantButton() {
  return (
    <button
      type="button"
      className="btn-ghost btn-sm"
      onClick={() => window.dispatchEvent(new CustomEvent("support:open"))}
      style={{ background: "rgba(255,255,255,.08)", borderColor: "rgba(255,248,238,.2)", color: "#FFF8EE" }}
    >
      Ask Payroll AI →
    </button>
  );
}
