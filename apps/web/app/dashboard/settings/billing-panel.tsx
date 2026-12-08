"use client";

import { useState } from "react";
import { PLANS, type PlanId, type BillingInterval } from "../../../lib/plans";

type BillingProps = {
  plan: string;
  planStatus: string;
  trialEndsAt: string | null;
  hasCustomer: boolean;
  isOwner: boolean;
  /** Show expired banner (redirected here from a gated route) */
  showExpiredBanner?: boolean;
};

const PLAN_LABELS: Record<string, string> = {
  free: "Free", starter: "Starter", growth: "Growth", scale: "Scale",
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  trialing:  { label: "Trial",     color: "var(--gold-strong)" },
  active:    { label: "Active",    color: "var(--success)" },
  past_due:  { label: "Past due",  color: "var(--critical)" },
  paused:    { label: "Paused",    color: "var(--brand)" },
  cancelled: { label: "Cancelled", color: "var(--ink-faint)" },
};

function daysLeft(iso: string | null): number | null {
  if (!iso) return null;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

export function BillingPanel({ plan, planStatus, trialEndsAt, hasCustomer, isOwner, showExpiredBanner }: BillingProps) {
  const [billing, setBilling]   = useState<BillingInterval>("monthly");
  const [loading, setLoading]   = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const [error, setError]       = useState("");
  const [currentStatus, setCurrentStatus] = useState(planStatus);
  const [redeemCode, setRedeemCode]       = useState("");
  const [redeemMsg, setRedeemMsg]         = useState<{ ok: boolean; text: string } | null>(null);
  const statusMeta = STATUS_META[currentStatus] ?? STATUS_META.active;
  const isPreview = currentStatus === "trialing" && !hasCustomer;
  const label = isPreview ? "Preview" : statusMeta.label;
  const days = daysLeft(trialEndsAt);

  function monthlyEq(planId: PlanId) {
    const p = PLANS.find((x) => x.id === planId)!;
    return billing === "annual"
      ? (p.annual.price / 12).toFixed(2)
      : p.monthly.price.toFixed(2);
  }

  async function handleCheckout(planId: PlanId) {
    setLoading(planId); setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId, billing,
          successUrl: `${window.location.origin}/dashboard/settings?billing=success`,
          cancelUrl:  `${window.location.origin}/dashboard/settings`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Checkout failed.");
      window.location.href = data.url;
    } catch (e: any) { setError(e.message); setLoading(null); }
  }

  async function handleSync() {
    setSyncLoading(true);
    setError("");
    try {
      const res = await fetch("/api/billing/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not sync billing.");
      window.location.reload();
    } catch (e: any) {
      setError(e.message);
      setSyncLoading(false);
    }
  }

  async function handlePortal() {
    setLoading("portal"); setError("");
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnUrl: window.location.href }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not open portal.");
      window.location.href = data.url;
    } catch (e: any) { setError(e.message); setLoading(null); }
  }

  async function handleRedeem() {
    if (!redeemCode.trim()) return;
    setLoading("redeem"); setRedeemMsg(null);
    try {
      const res = await fetch("/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: redeemCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRedeemMsg({ ok: false, text: data.error ?? "Invalid or expired code." });
      } else {
        setRedeemMsg({ ok: true, text: "✓ Code applied — your discount is now active." });
        setRedeemCode("");
      }
    } catch { setRedeemMsg({ ok: false, text: "Network error. Please try again." }); }
    setLoading(null);
  }

  async function handlePause() {
    const action = currentStatus === "paused" ? "resume" : "pause";
    setLoading(action); setError("");
    try {
      const res = await fetch("/api/billing/pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Action failed.");
      setCurrentStatus(action === "pause" ? "paused" : "active");
    } catch (e: any) { setError(e.message); }
    setLoading(null);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

      {/* Expired / access-lost banner */}
      {showExpiredBanner && (
        <div style={{
          padding: "14px 18px", borderRadius: "var(--radius)",
          background: "var(--critical-bg)", border: "1px solid #fecaca",
          display: "flex", alignItems: "flex-start", gap: 12,
        }}>
          <span style={{ fontSize: "1.2rem" }}>🔒</span>
          <div>
            <div style={{ fontWeight: 700, color: "var(--critical)", marginBottom: 3 }}>Your preview or trial has ended</div>
            <div style={{ fontSize: "0.87rem", color: "#7f1d1d" }}>
              Your access to Sky Payroll is paused. Choose a plan below to restore full access — payroll runs, reports, and all features will be immediately available again.
            </div>
          </div>
        </div>
      )}

      {/* Paused banner */}
      {currentStatus === "paused" && !showExpiredBanner && (
        <div style={{
          padding: "14px 18px", borderRadius: "var(--radius)",
          background: "#f5f3ff", border: "1px solid #ddd6fe",
          display: "flex", alignItems: "flex-start", gap: 12,
        }}>
          <span style={{ fontSize: "1.2rem" }}>⏸</span>
          <div>
            <div style={{ fontWeight: 700, color: "#5b21b6", marginBottom: 3 }}>Subscription paused</div>
            <div style={{ fontSize: "0.87rem", color: "#4c1d95" }}>
              Billing is on hold. Your data is safe and you can resume anytime. Resume to restore full access to all features.
            </div>
          </div>
        </div>
      )}

      {/* Current plan badge */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "16px 20px", background: "var(--paper-sunken)",
        borderRadius: "var(--radius)", border: "1px solid var(--line)",
      }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {PLAN_LABELS[plan] ?? plan} plan
          </div>
          {trialEndsAt && days !== null && planStatus === "trialing" && (
            <div style={{ marginTop: 4, fontSize: "0.83rem", color: days <= 5 ? "var(--critical)" : "var(--gold-strong)" }}>
              {days > 0
                ? `${days} day${days !== 1 ? "s" : ""} left in your ${isPreview ? "preview" : "trial"}`
                : `${isPreview ? "Preview" : "Trial"} ended`}
            </div>
          )}
        </div>
        <span style={{
          padding: "3px 12px", borderRadius: 99,
          background: `${statusMeta.color}18`, color: statusMeta.color,
          fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em",
        }}>
          {label}
        </span>
      </div>

      {error && (
        <p style={{ padding: "10px 14px", borderRadius: "var(--radius)", background: "var(--critical-bg)", border: "1px solid #fecaca", color: "var(--critical)", fontSize: "0.88rem" }}>
          {error}
        </p>
      )}

      {/* Manage billing */}
      {hasCustomer && currentStatus !== "cancelled" && isOwner && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <p style={{ fontSize: "0.88rem", color: "var(--ink-soft)", margin: 0 }}>
            View invoices, update your payment method, or cancel.
          </p>
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <button onClick={handleSync} disabled={syncLoading} className="btn btn-secondary btn-sm">
              {syncLoading ? "Syncing…" : "Refresh from Stripe"}
            </button>
            {/* Pause / Resume — only for active subscriptions (not trialing) */}
            {(currentStatus === "active" || currentStatus === "paused") && (
              <button
                onClick={handlePause}
                disabled={!!loading}
                style={{
                  padding: "9px 16px", borderRadius: "var(--radius)", fontSize: "0.88rem",
                  border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-body)",
                  cursor: loading ? "wait" : "pointer", fontWeight: 600,
                }}
              >
                {loading === "pause" || loading === "resume"
                  ? "Please wait…"
                  : currentStatus === "paused" ? "▶ Resume" : "⏸ Pause"}
              </button>
            )}
            <button onClick={handlePortal} disabled={!!loading} className="btn-primary"
              style={{ padding: "9px 20px" }}>
              {loading === "portal" ? "Opening…" : "Manage billing ↗"}
            </button>
          </div>
        </div>
      )}

      {/* Redeem code */}
      {isOwner && (
        <div style={{
          padding: "16px 20px", borderRadius: "var(--radius)",
          border: "1px solid var(--line)", background: "var(--paper-sunken)",
        }}>
          <div style={{ fontWeight: 600, fontSize: "0.9rem", marginBottom: 8 }}>🎟 Redeem a code</div>
          <p style={{ fontSize: "0.82rem", color: "var(--ink-soft)", margin: "0 0 10px", lineHeight: 1.5 }}>
            Have a referral reward or promotional code? Enter it here to apply a discount to your current subscription.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              type="text"
              placeholder="e.g. REFER-ABC123"
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && handleRedeem()}
              style={{
                flex: 1, minWidth: 160,
                padding: "9px 12px", borderRadius: "var(--radius)",
                border: "1px solid var(--line)", background: "var(--paper)",
                fontSize: "0.88rem", fontFamily: "var(--font-mono)", letterSpacing: "0.04em",
              }}
            />
            <button
              onClick={handleRedeem}
              disabled={!!loading || !redeemCode.trim()}
              className="btn-primary"
              style={{ padding: "9px 20px", flexShrink: 0 }}
            >
              {loading === "redeem" ? "Applying…" : "Apply"}
            </button>
          </div>
          {redeemMsg && (
            <p style={{
              marginTop: 10, padding: "8px 12px", borderRadius: "var(--radius)",
              fontSize: "0.83rem",
              background: redeemMsg.ok ? "rgba(21,128,61,.08)" : "rgba(185,28,28,.08)",
              color: redeemMsg.ok ? "var(--success)" : "var(--critical)",
              border: `1px solid ${redeemMsg.ok ? "rgba(21,128,61,.2)" : "rgba(185,28,28,.2)"}`,
            }}>
              {redeemMsg.text}
            </p>
          )}
        </div>
      )}

      {/* Plan picker */}
      {isOwner && (
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <p style={{ fontSize: "0.9rem", fontWeight: 600, margin: 0 }}>
              {planStatus === "cancelled" ? "Reactivate" : plan === "free" ? "Choose a plan" : "Change plan"}
            </p>

            {/* Monthly / Annual toggle */}
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: "0.82rem", color: billing === "monthly" ? "var(--ink)" : "var(--ink-faint)", fontWeight: billing === "monthly" ? 600 : 400 }}>Monthly</span>
              <button
                onClick={() => setBilling((b) => b === "monthly" ? "annual" : "monthly")}
                style={{
                  width: 44, height: 24, borderRadius: 99, border: "none", cursor: "pointer",
                  background: billing === "annual" ? "var(--brand)" : "var(--line-strong)",
                  position: "relative", transition: "background 0.2s",
                }}
                aria-label="Toggle annual billing"
              >
                <span style={{
                  position: "absolute", top: 3,
                  left: billing === "annual" ? 23 : 3,
                  width: 18, height: 18, borderRadius: "50%", background: "#fff",
                  transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                }} />
              </button>
              <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <span style={{ fontSize: "0.82rem", color: billing === "annual" ? "var(--ink)" : "var(--ink-faint)", fontWeight: billing === "annual" ? 600 : 400 }}>Annual</span>
                {billing === "annual" && (
                  <span style={{ fontSize: "0.72rem", background: "#d1fae5", color: "#065f46", borderRadius: 99, padding: "1px 7px", fontWeight: 700 }}>Save ~17%</span>
                )}
              </span>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
            {PLANS.map((p) => {
              const isCurrent = p.id === plan && planStatus === "active";
              const billedAmt = billing === "annual" ? p.annual.price : p.monthly.price;
              return (
                <div key={p.id} style={{
                  padding: "18px 20px", borderRadius: "var(--radius)",
                  border: isCurrent ? "2px solid var(--brand)" : "1px solid var(--line)",
                  background: isCurrent ? "color-mix(in srgb, var(--brand) 6%, var(--paper))" : "var(--paper-sunken)",
                  display: "flex", flexDirection: "column", gap: 8,
                }}>
                  <div style={{ fontWeight: 700 }}>{p.label}</div>
                  <div>
                    <span style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--brand)" }}>
                      ${monthlyEq(p.id)}
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "var(--ink-soft)" }}> CAD/mo</span>
                    {billing === "annual" && (
                      <div style={{ fontSize: "0.75rem", color: "var(--ink-faint)", marginTop: 2 }}>
                        Billed ${billedAmt.toFixed(0)}/year
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "var(--ink-soft)" }}>{p.employees}</div>
                  {isCurrent ? (
                    <div style={{ marginTop: 4, fontSize: "0.8rem", color: "var(--brand)", fontWeight: 600 }}>✓ Current plan</div>
                  ) : (
                    <button onClick={() => handleCheckout(p.id)} disabled={!!loading} className="btn-primary"
                      style={{ marginTop: 4, padding: "8px 14px", fontSize: "0.85rem" }}>
                      {loading === p.id ? "Loading…" : "Select"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <p style={{ marginTop: 12, fontSize: "0.78rem", color: "var(--ink-faint)" }}>
            All prices in Canadian dollars. Annual plans are billed as a single payment once per year. Cancel any time.
          </p>
        </div>
      )}

      {!isOwner && (
        <p style={{ fontSize: "0.88rem", color: "var(--ink-soft)" }}>
          Only the organization owner can manage billing and subscriptions.
        </p>
      )}
    </div>
  );
}
