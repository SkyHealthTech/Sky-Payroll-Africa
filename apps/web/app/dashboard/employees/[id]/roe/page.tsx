"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

const REASON_CODES = [
  { code: "A", label: "A — Shortage of work / end of contract or season" },
  { code: "B", label: "B — Strike or lockout" },
  { code: "C", label: "C — Return to school" },
  { code: "D", label: "D — Illness or injury" },
  { code: "E", label: "E — Quit" },
  { code: "F", label: "F — Maternity" },
  { code: "G", label: "G — Retirement" },
  { code: "H", label: "H — Work sharing" },
  { code: "J", label: "J — Apprentice training" },
  { code: "K", label: "K — Other" },
  { code: "M", label: "M — Dismissal" },
  { code: "N", label: "N — Leave of absence" },
  { code: "P", label: "P — Parental" },
  { code: "Z", label: "Z — Compassionate care or family caregiver" },
];

const PAY_FREQUENCIES = [
  { code: "W",  label: "Weekly" },
  { code: "B",  label: "Bi-weekly" },
  { code: "S",  label: "Semi-monthly" },
  { code: "M",  label: "Monthly" },
];

export default function RoePage() {
  const { id } = useParams<{ id: string }>();

  const [reasonCode,   setReasonCode]   = useState("A");
  const [lastDayPaid,  setLastDayPaid]  = useState("");
  const [frequency,    setFrequency]    = useState("B");
  const [comments,     setComments]     = useState("");

  const pdfUrl = lastDayPaid
    ? `/dashboard/employees/${id}/roe/pdf?reason=${reasonCode}&lastDay=${lastDayPaid}&freq=${frequency}&comments=${encodeURIComponent(comments)}`
    : null;

  return (
    <div className="page">
      <p className="page-sub">
        <Link href={`/dashboard/employees/${id}`}>← Edit employee</Link>
      </p>
      <h1>Issue Record of Employment (ROE)</h1>
      <p className="page-sub">
        Service Canada requires an ROE within 5 calendar days of the last day paid.
      </p>

      <div className="panel">
        <div className="panel-head"><h3>ROE details</h3></div>
        <div className="panel-body">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="last_day">Last day for which paid (Block 4)</label>
              <input
                id="last_day"
                type="date"
                value={lastDayPaid}
                onChange={e => setLastDayPaid(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="frequency">Payroll frequency (Block 10)</label>
              <select id="frequency" value={frequency} onChange={e => setFrequency(e.target.value)}>
                {PAY_FREQUENCIES.map(f => (
                  <option key={f.code} value={f.code}>{f.label}</option>
                ))}
              </select>
            </div>

            <div className="field full">
              <label htmlFor="reason">Reason for issuing ROE (Block 16)</label>
              <select id="reason" value={reasonCode} onChange={e => setReasonCode(e.target.value)}>
                {REASON_CODES.map(r => (
                  <option key={r.code} value={r.code}>{r.label}</option>
                ))}
              </select>
            </div>

            <div className="field full">
              <label htmlFor="comments">Comments — Block 18 (optional)</label>
              <input
                id="comments"
                type="text"
                maxLength={150}
                placeholder="e.g. Seasonal layoff — expected to recall in spring"
                value={comments}
                onChange={e => setComments(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginTop: 20, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            {pdfUrl ? (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ width: "auto", paddingLeft: 24, paddingRight: 24, textDecoration: "none", display: "inline-block", lineHeight: "2.4" }}
              >
                Generate ROE PDF
              </a>
            ) : (
              <button className="btn-primary" disabled style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
                Generate ROE PDF
              </button>
            )}
            {!lastDayPaid && (
              <p style={{ fontSize: "0.82rem", color: "var(--ink-faint)", margin: 0 }}>
                Select the last day paid to enable the PDF.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>After generating the ROE</h3></div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            "Log in to Service Canada's ROE Web (canada.ca/en/employment-social-development/services/my-account/roe.html) to file electronically — required for 10+ employees.",
            "Give a copy to the employee so they can apply for EI if needed.",
            "If the employee returns within 52 weeks of the first ROE, issue a new ROE — do not amend the original.",
            "Keep copies for 6 years. Service Canada may audit.",
          ].map((item, i) => (
            <div key={i} style={{
              display: "flex", gap: 12, alignItems: "flex-start",
              padding: "10px 14px", background: "var(--paper-sunken)",
              borderRadius: "var(--radius)", border: "1px solid var(--line)"
            }}>
              <span style={{ fontWeight: 700, color: "var(--brand-strong)", minWidth: 20 }}>{i + 1}.</span>
              <span style={{ fontSize: "0.88rem" }}>{item}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
