"use client";

import { useTransition, useState } from "react";
import { generateInvite } from "../../../lib/actions/invites";

interface InviteButtonProps {
  employeeId: string;
  employeeName: string;
  /** Employee's email — shown in the success message so employer knows where it was sent */
  employeeEmail: string;
}

/**
 * Sends a Sky Payroll invite email directly to the employee's email address.
 * The server action creates a single-use 7-day token and emails it via Resend
 * from noreply@skyhealthtech.ca — no copy-paste required.
 */
export function InviteButton({ employeeId, employeeName, employeeEmail }: InviteButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<"idle" | "sent" | "no-email" | "send-failed" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleInvite() {
    setStatus("idle");
    setErrorMsg(null);

    startTransition(async () => {
      const result = await generateInvite(employeeId);

      if ("error" in result) {
        setStatus("error");
        setErrorMsg(result.error);
        return;
      }

      if (result.sent) {
        setStatus("sent");
        setTimeout(() => setStatus("idle"), 5000);
      } else if (!result.email) {
        setStatus("no-email");
        setTimeout(() => setStatus("idle"), 5000);
      } else {
        // Has email but Resend rejected it — show the actual error from Resend
        setStatus("send-failed");
        setErrorMsg(result.emailError ?? "Email not delivered — check RESEND_API_KEY in Vercel env vars and verify skyhealthtech.ca in Resend dashboard");
        setTimeout(() => setStatus("idle"), 10000);
      }
    });
  }

  const sentTo = employeeEmail || null;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <button
        type="button"
        onClick={handleInvite}
        disabled={isPending || status === "sent"}
        className="icon-btn"
        title={
          sentTo
            ? `Send invite email to ${employeeName} at ${sentTo}`
            : `${employeeName} has no email address on file`
        }
        style={{
          color:
            status === "sent"
              ? "var(--success, var(--success))"
              : status === "error" || status === "no-email" || status === "send-failed"
              ? "var(--error, var(--critical))"
              : undefined,
        }}
      >
        {isPending
          ? "Sending…"
          : status === "sent"
          ? "✓ Invite sent"
          : status === "no-email"
          ? "No email on file"
          : status === "send-failed"
          ? "⚠ Send failed"
          : "Invite"}
      </button>
      {status === "sent" && sentTo && (
        <span style={{ fontSize: "0.75rem", color: "var(--ink-faint)" }}>
          → {sentTo}
        </span>
      )}
      {(status === "error" || status === "send-failed") && errorMsg && (
        <span style={{ fontSize: "0.75rem", color: "var(--error, var(--critical))" }}>
          {errorMsg}
        </span>
      )}
      {status === "no-email" && (
        <span style={{ fontSize: "0.75rem", color: "var(--error, var(--critical))" }}>
          Add an email address to invite this employee
        </span>
      )}
    </span>
  );
}
