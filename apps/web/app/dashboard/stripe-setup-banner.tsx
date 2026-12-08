"use client";

import Link from "next/link";
import { useState } from "react";

interface Props {
  plan: string;
  planStatus: string;
  trialEndsAt: string | null;
  hasStripe: boolean;
  isOwner: boolean;
  payRunDone: boolean;
}

function daysLeft(iso: string | null): number | null {
  if (!iso) return null;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

export function StripeSetupBanner({
  plan,
  planStatus,
  trialEndsAt,
  hasStripe,
  isOwner,
  payRunDone,
}: Props) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || !isOwner) return null;

  const days = daysLeft(trialEndsAt);
  const onFreePlan = plan === "free";
  const onTrial = planStatus === "trialing";
  const isPreview = onTrial && !hasStripe;
  const trialExpiringSoon = onTrial && days !== null && days <= 7;
  const isCancelled = planStatus === "cancelled";

  // Show for: free plan, any trial, or cancelled
  if (!onFreePlan && !onTrial && !isCancelled) return null;

  const subscribeDone = hasStripe && !isCancelled;

  // Hide banner once subscribed — only re-surface if trial expiring or cancelled
  if (subscribeDone && !trialExpiringSoon && !isCancelled) return null;

  let urgentText = "";
  if (isCancelled) {
    urgentText = "Your subscription was cancelled. Reactivate to continue running payroll.";
  } else if (trialExpiringSoon) {
    urgentText = isPreview
      ? `Your free preview ends in ${days} day${days !== 1 ? "s" : ""}. Choose a plan to start your 30-day trial.`
      : `Your free trial ends in ${days} day${days !== 1 ? "s" : ""}. Subscribe to keep access.`;
  }

  const steps: Array<{
    num: number;
    done: boolean;
    label: string;
    desc: string;
    cta: { label: string; href: string } | null;
  }> = [
    {
      num: 1,
      done: true,
      label: "Create your account",
      desc: "You're signed in and your business is set up.",
      cta: null,
    },
    {
      num: 2,
      done: subscribeDone,
      label: "Choose a subscription plan",
      desc: subscribeDone
        ? "Payment method on file."
        : "Starter, Growth, or Scale — cancel any time.",
      cta: subscribeDone
        ? null
        : { label: "View plans", href: "/dashboard/settings#billing" },
    },
    {
      num: 3,
      done: payRunDone,
      label: "Run your first payroll",
      desc: payRunDone
        ? "First payroll complete — you're all set."
        : "Add employees and process your first payroll run.",
      cta: !payRunDone && subscribeDone
        ? { label: "Go to Payroll", href: "/dashboard/payroll" }
        : null,
    },
  ];

  return (
    <div className="setup-banner">
      {/* Dismiss */}
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss setup banner"
        style={{
          position: "absolute",
          top: 12,
          right: 14,
          background: "none",
          border: "none",
          cursor: "pointer",
          color: "var(--ink-faint)",
          fontSize: "1.1rem",
          lineHeight: 1,
          padding: 4,
        }}
      >
        ×
      </button>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <div
          style={{
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: "10px",
            background:
              "radial-gradient(circle at 32% 28%, #c8912f, #8a4b26 65%, #5e3116 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#fff",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: "0.85rem",
            boxShadow: "0 2px 6px rgba(43,27,16,0.28)",
          }}
        >
          SP
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: "1rem", color: "var(--ink)", lineHeight: 1.3 }}>
            Get started with Sky Payroll
          </div>
          <p style={{ fontSize: "0.82rem", color: "var(--ink-soft)", margin: 0, marginTop: 1 }}>
            {onTrial && !trialExpiringSoon && days !== null
              ? `${isPreview ? "Free preview" : "Free trial"} â€” ${days} day${days !== 1 ? "s" : ""} remaining.`
              : "5-day free preview, then a 30-day free trial when you choose a plan."}
          </p>
        </div>
      </div>

      {/* Urgent alert */}
      {urgentText && (
        <div
          style={{
            marginBottom: 16,
            padding: "9px 12px",
            background: "var(--warn-bg)",
            border: "1px solid rgba(156,95,27,0.22)",
            borderRadius: "12px",
            fontSize: "0.84rem",
            color: "var(--warn)",
            fontWeight: 500,
          }}
        >
          ⚠ {urgentText}
        </div>
      )}

      {/* Vertical stepper */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {steps.map((step, i) => {
          const isLast = i === steps.length - 1;
          return (
            <div
              key={step.num}
              style={{ display: "flex", gap: 14, paddingBottom: isLast ? 0 : 18, position: "relative" }}
            >
              {/* Connector line */}
              {!isLast && (
                <div
                  style={{
                    position: "absolute",
                    left: 13,
                    top: 29,
                    bottom: 0,
                    width: 2,
                    background: step.done
                      ? "linear-gradient(to bottom, rgba(200,145,47,0.6), rgba(200,145,47,0.15))"
                      : "var(--line)",
                    borderRadius: 1,
                  }}
                />
              )}

              {/* Step circle */}
              <div
                style={{
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  borderRadius: "50%",
                  zIndex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: step.done ? "0.88rem" : "0.78rem",
                  fontWeight: 700,
                  transition: "all 0.2s",
                  ...(step.done
                    ? {
                        background: "linear-gradient(135deg, #c8912f, #7c3a14)",
                        color: "#fff",
                        boxShadow: "0 1px 4px rgba(138,75,38,0.35)",
                      }
                    : !subscribeDone && step.num === 2
                    ? {
                        background: "var(--paper-raised)",
                        color: "var(--brand)",
                        border: "2px solid var(--brand)",
                      }
                    : !payRunDone && subscribeDone && step.num === 3
                    ? {
                        background: "var(--paper-raised)",
                        color: "var(--brand)",
                        border: "2px solid var(--brand)",
                      }
                    : {
                        background: "var(--paper-sunken)",
                        color: "var(--ink-faint)",
                        border: "2px solid var(--line)",
                      }),
                }}
              >
                {step.done ? "✓" : step.num}
              </div>

              {/* Step body */}
              <div style={{ flex: 1, minWidth: 0, paddingTop: 3 }}>
                <div
                  style={{
                    fontWeight: step.done ? 500 : 600,
                    fontSize: "0.9rem",
                    color: step.done ? "var(--ink-soft)" : "var(--ink)",
                    textDecoration: step.done ? "line-through" : "none",
                    opacity: step.done ? 0.6 : 1,
                    marginBottom: step.done ? 0 : 3,
                    lineHeight: 1.4,
                  }}
                >
                  {step.label}
                </div>

                {!step.done && (
                  <div
                    style={{
                      fontSize: "0.82rem",
                      color: "var(--ink-soft)",
                      lineHeight: 1.5,
                      marginBottom: step.cta ? 10 : 0,
                    }}
                  >
                    {step.desc}
                  </div>
                )}

                {step.cta && !step.done && (
                  <Link
                    href={step.cta.href}
                    className="btn-primary btn-sm"
                    style={{
                      display: "inline-flex",
                      textDecoration: "none",
                      paddingLeft: 16,
                      paddingRight: 16,
                      gap: 4,
                    }}
                  >
                    {step.cta.label} →
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <p
        style={{
          marginTop: 16,
          paddingTop: 14,
          borderTop: "1px solid var(--line)",
          fontSize: "0.75rem",
          color: "var(--ink-faint)",
          marginBottom: 0,
          lineHeight: 1.5,
        }}
      >
        All plans include unlimited payroll runs · CRA remittance tracking · T4s · EFT · Cancel any time
      </p>
    </div>
  );
}
