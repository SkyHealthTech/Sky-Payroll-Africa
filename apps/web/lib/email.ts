/**
 * Sky Payroll — transactional email via Resend
 *
 * All emails are sent from noreply@skyhealthtech.ca.
 * To activate: add RESEND_API_KEY to your .env.local and Vercel env vars.
 * Get a key at https://resend.com — free tier (3,000 emails/mo) is plenty to start.
 */

import { Resend } from "resend";

const FROM = "Sky Payroll <noreply@skyhealthtech.ca>";
const SUPPORT = "support@skyhealthtech.ca";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://payroll.skyhealthtech.ca";

function getResend(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set — add it to your Vercel environment variables.");
  return new Resend(key);
}

// ─── Shared brand shell ────────────────────────────────────────────────────────

function shell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      background: #f5ede0;
      color: #2d1f10;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      max-width: 580px;
      margin: 40px auto;
      background: #fffdf8;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 4px 24px rgba(100,50,15,0.10);
    }
    .header {
      background: linear-gradient(135deg, #c8912f 0%, #8a4b26 60%, #5e3116 100%);
      padding: 32px 40px 28px;
      text-align: center;
    }
    .logo-wrap {
      display: block;
      width: 56px; height: 56px;
      margin: 0 auto 10px;
      border-radius: 14px;
      overflow: hidden;
      background: rgba(255,255,255,0.15);
      border: 2px solid rgba(255,255,255,0.25);
    }
    .logo-wrap img {
      width: 56px; height: 56px;
      display: block;
      object-fit: contain;
    }
    .header-name {
      font-size: 1.35rem;
      font-weight: 700;
      color: #fff;
      letter-spacing: -0.3px;
    }
    .header-tag {
      font-size: 0.8rem;
      color: rgba(255,255,255,0.7);
      margin-top: 2px;
      font-style: italic;
    }
    .body {
      padding: 36px 40px;
    }
    h1 {
      font-size: 1.45rem;
      font-weight: 700;
      color: #2d1f10;
      margin-bottom: 12px;
      line-height: 1.3;
    }
    p {
      font-size: 0.97rem;
      line-height: 1.7;
      color: #4a3020;
      margin-bottom: 16px;
    }
    .cta-wrap {
      text-align: center;
      margin: 30px 0;
    }
    .cta {
      display: inline-block;
      background: linear-gradient(135deg, #c8912f, #8a4b26);
      color: #fff !important;
      text-decoration: none;
      font-weight: 700;
      font-size: 0.97rem;
      padding: 14px 36px;
      border-radius: 10px;
      letter-spacing: 0.2px;
      box-shadow: 0 4px 12px rgba(138,75,38,0.35);
    }
    .cta:hover { background: linear-gradient(135deg, #b57e25, #7a3d1e); }
    .divider {
      border: none;
      border-top: 1px solid #f0e2cc;
      margin: 28px 0;
    }
    .info-box {
      background: rgba(200,145,47,0.07);
      border: 1.5px solid rgba(200,145,47,0.22);
      border-radius: 10px;
      padding: 18px 22px;
      margin-bottom: 20px;
    }
    .info-box p { margin-bottom: 0; font-size: 0.9rem; }
    .step-list { list-style: none; padding: 0; margin: 16px 0 20px; }
    .step-list li {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 14px;
      font-size: 0.93rem;
      color: #3d2610;
      line-height: 1.5;
    }
    .step-num {
      flex-shrink: 0;
      width: 26px; height: 26px;
      border-radius: 50%;
      background: linear-gradient(135deg, #c8912f, #8a4b26);
      color: #fff;
      font-size: 0.78rem;
      font-weight: 700;
      display: flex; align-items: center; justify-content: center;
    }
    .tag-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin: 4px 0 18px;
    }
    .tag {
      background: rgba(200,145,47,0.12);
      border: 1px solid rgba(200,145,47,0.25);
      color: #7a3d1e;
      font-size: 0.8rem;
      font-weight: 600;
      padding: 4px 12px;
      border-radius: 20px;
    }
    .footer {
      background: #fdf5e8;
      border-top: 1px solid #f0e2cc;
      padding: 22px 40px;
      text-align: center;
    }
    .footer p {
      font-size: 0.78rem;
      color: #9a7450;
      margin-bottom: 4px;
      line-height: 1.5;
    }
    .footer a { color: #8a4b26; text-decoration: none; }
    .url-fallback {
      background: #fdf5e8;
      border: 1px solid #e8d0aa;
      border-radius: 8px;
      padding: 12px 16px;
      font-size: 0.82rem;
      color: #7a3d1e;
      word-break: break-all;
      margin: 6px 0 16px;
    }
    @media (max-width: 620px) {
      .wrapper { margin: 0; border-radius: 0; }
      .body, .header { padding-left: 24px; padding-right: 24px; }
      .footer { padding-left: 24px; padding-right: 24px; }
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <div class="logo-wrap">
        <img src="https://payroll.skyhealthtech.ca/icon-payroll-192.png" alt="Sky Payroll" width="56" height="56" />
      </div>
      <div class="header-name">Sky Payroll</div>
      <div class="header-tag">Give to Caesar. Give to Paul.</div>
    </div>
    <div class="body">
      ${body}
    </div>
    <div class="footer">
      <p>Sky Health Technologies Inc. · <a href="https://skyhealthtech.ca">skyhealthtech.ca</a></p>
      <p>Questions? <a href="mailto:${SUPPORT}">${SUPPORT}</a></p>
      <p style="margin-top:8px;">You received this email because an action was taken on your Sky Payroll account.</p>
    </div>
  </div>
</body>
</html>`;
}

// ─── Template: Employee Invite ─────────────────────────────────────────────────

interface InviteEmailParams {
  to: string;
  employeeName: string;
  orgName: string;
  inviterName: string;
  inviteUrl: string;
}

export async function sendInviteEmail(params: InviteEmailParams) {
  const resend = getResend();

  const { to, employeeName, orgName, inviterName, inviteUrl } = params;
  const firstName = employeeName.split(" ")[0];

  const body = `
    <h1>You've been invited to Sky Payroll</h1>
    <p>Hi ${firstName},</p>
    <p><strong>${inviterName}</strong> has added you to <strong>${orgName}</strong>'s payroll on Sky Payroll.
    Accept the invitation to view your pay stubs, tax forms, and employment records — all in one place.</p>

    <div class="cta-wrap">
      <a href="${inviteUrl}" class="cta">Accept Invitation →</a>
    </div>

    <div class="url-fallback">
      ${inviteUrl}
    </div>

    <div class="info-box">
      <p>⏱ This invitation link expires in <strong>7 days</strong>. If it expires, ask your employer to send a new one.</p>
    </div>

    <hr class="divider" />

    <p style="font-size:0.88rem; color:#9a7450;">
      If you weren't expecting this invitation or don't recognise <strong>${orgName}</strong>, you can safely ignore this email.
      No account will be created unless you click the link above.
    </p>
  `;

  const { error: sendErr } = await resend.emails.send({
    from: FROM,
    to,
    subject: `${inviterName} invited you to join ${orgName} on Sky Payroll`,
    html: shell(`Invitation to ${orgName} on Sky Payroll`, body),
  });
  if (sendErr) {
    throw new Error(`Resend rejected the invite to ${to}: ${sendErr.message}`);
  }
}

// ─── Template: Welcome Email (sent when employer subscribes) ──────────────────

interface WelcomeEmailParams {
  to: string;
  ownerName: string;
  orgName: string;
  plan: string; // "starter" | "growth" | "scale"
}

const PLAN_LABELS: Record<string, { label: string; colour: string }> = {
  starter: { label: "Starter", colour: "#7a9e3b" },
  growth:  { label: "Growth",  colour: "#2b7fc1" },
  scale:   { label: "Scale",   colour: "#8a4b26" },
};

export async function sendWelcomeEmail(params: WelcomeEmailParams) {
  const resend = getResend();

  const { to, ownerName, orgName, plan } = params;
  const firstName = ownerName.split(" ")[0] || ownerName;
  const planInfo = PLAN_LABELS[plan] ?? PLAN_LABELS.starter;

  const body = `
    <h1>Welcome to Sky Payroll, ${firstName}! 🎉</h1>
    <p>Your <strong>${orgName}</strong> account is active and ready to go. Set up your team at your own pace and explore the app however your business works.</p>
    <p>Here's what to do next:</p>

    <ul class="step-list">
      <li>
        <div class="step-num">1</div>
        <div><strong>Add your employees</strong> — enter their name, province, pay rate, and SIN. You can also invite them to the platform so they can see their own stubs.</div>
      </li>
      <li>
        <div class="step-num">2</div>
        <div><strong>Set up your bank / EFT details</strong> — in Settings → EFT you can enter your originator info so Sky Payroll can generate CPA 005 EFT files for direct deposit.</div>
      </li>
      <li>
        <div class="step-num">3</div>
        <div><strong>Run your first payroll</strong> — Sky Payroll automatically calculates CPP, EI, and federal + provincial income tax for every province in Canada.</div>
      </li>
    </ul>

    <div class="cta-wrap">
      <a href="${APP_URL}/dashboard" class="cta">Go to your Dashboard →</a>
    </div>

    <hr class="divider" />

    <p style="font-size:0.9rem; font-weight:600; margin-bottom:8px;">Your plan includes:</p>
    <div class="tag-row">
      <span class="tag">Unlimited payroll runs</span>
      <span class="tag">CRA remittance tracking</span>
      <span class="tag">T4 slips</span>
      <span class="tag">ROE generation</span>
      <span class="tag">EFT file export</span>
      <span class="tag">Employee self-serve portal</span>
    </div>

    <div class="info-box">
      <p>You're on the <strong style="color:${planInfo.colour};">${planInfo.label} plan</strong>.
      Manage your billing, upgrade, or cancel any time from
      <a href="${APP_URL}/dashboard/settings" style="color:#8a4b26;">Settings → Billing</a>.</p>
    </div>

    <p>Have questions or need a hand getting started?
    Reply to this email or reach us at <a href="mailto:${SUPPORT}" style="color:#8a4b26;">${SUPPORT}</a> — we're a real team and we'll respond fast.</p>
  `;

  await resend.emails.send({
    from: FROM,
    to,
    subject: `Welcome to Sky Payroll — ${orgName} is all set`,
    html: shell("Welcome to Sky Payroll", body),
  });
}

// ─── Template: Trial Ending Reminder ─────────────────────────────────────────

interface PreviewWelcomeEmailParams {
  to: string;
  ownerName: string;
  orgName: string;
  previewEndsAt: string;
}

/**
 * Welcome email for a newly provisioned organization, before any subscription
 * exists. This is deliberately separate from sendWelcomeEmail(), which talks
 * about an active paid plan.
 */
export async function sendPreviewWelcomeEmail(params: PreviewWelcomeEmailParams) {
  const resend = getResend();
  const { to, ownerName, orgName, previewEndsAt } = params;
  const firstName = ownerName.split(" ")[0] || "there";
  const endDate = new Date(previewEndsAt).toLocaleDateString("en-CA", {
    year: "numeric", month: "long", day: "numeric",
  });

  await resend.emails.send({
    from: FROM,
    to,
    subject: `Your Sky Payroll preview is ready — ${orgName}`,
    html: shell(
      "Your Sky Payroll preview",
      `<h1>Welcome to Sky Payroll, ${firstName}</h1>
       <p><strong>${orgName}</strong> is set up and ready for its 5-day free preview.</p>
       <p>Set up your team at your own pace and explore the app however your business works.</p>
       <p>Your preview runs until <strong>${endDate}</strong>. When you choose a plan, your
          30-day free trial starts — no payment is taken during the preview.</p>
       <div class="cta-wrap"><a href="${APP_URL}/dashboard" class="cta">Open your dashboard →</a></div>
       <p>Next steps: add your employees, enter your EFT details, and run your first payroll.</p>
       <p>Questions? Reply to this email or reach us at
          <a href="mailto:${SUPPORT}">${SUPPORT}</a>.</p>`,
    ),
  });
}

interface TrialEndingEmailParams {
  to: string;
  ownerName: string;
  orgName: string;
  trialEndsAt: Date;
  daysLeft: number;
}

export async function sendTrialEndingEmail(params: TrialEndingEmailParams) {
  const resend = getResend();

  const { to, ownerName, orgName, trialEndsAt, daysLeft } = params;
  const firstName = ownerName.split(" ")[0] || ownerName;
  const endDateStr = trialEndsAt.toLocaleDateString("en-CA", {
    weekday: "long", month: "long", day: "numeric",
  });

  const body = `
    <h1>Your free trial ends in ${daysLeft} day${daysLeft !== 1 ? "s" : ""}</h1>
    <p>Hi ${firstName},</p>
    <p>Your <strong>${orgName}</strong> Sky Payroll trial expires on <strong>${endDateStr}</strong>.
    After that, you won't be able to run payroll, access employee records, or generate T4s until a plan is active.</p>

    <div class="cta-wrap">
      <a href="${APP_URL}/dashboard/settings#billing" class="cta">Choose a plan →</a>
    </div>

    <p style="font-size:0.9rem; font-weight:600; margin-bottom:8px;">What's included in every plan:</p>
    <div class="tag-row">
      <span class="tag">Unlimited payroll runs</span>
      <span class="tag">CRA remittances</span>
      <span class="tag">T4 slips + ROE</span>
      <span class="tag">EFT direct deposit</span>
      <span class="tag">Employee portal</span>
    </div>

    <hr class="divider" />

    <div class="info-box">
      <p>💳 Plans start at <strong>$7.50/month</strong> for up to 5 employees. Cancel any time — no contracts, no fees.
      All your data is preserved either way.</p>
    </div>

    <p style="font-size:0.88rem; color:#9a7450;">
      If you have any questions before committing, reply to this email — we're happy to walk you through the right plan for your team size.
    </p>
  `;

  await resend.emails.send({
    from: FROM,
    to,
    subject: `⏰ Your Sky Payroll trial ends ${daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`} — don't lose your data`,
    html: shell("Your Sky Payroll trial is ending", body),
  });
}

// ─── Template: Payroll EFT ready (auto-generated after ACSS confirms) ────────

interface PayrollReadyEmailParams {
  to: string;
  ownerName: string;
  orgName: string;
  periodEnd: string;       // "2026-10-31"
  employeeCount: number;
  totalAmountCents: number;
  eftFilename: string;     // "payroll_eft_20261031.txt"
  eftFileContent: string;  // raw CPA 005 file text
}

/**
 * Sent to the org owner after Stripe ACSS confirms the employer debit.
 * Attaches the CPA 005 EFT file and instructs them to upload to their bank.
 */
export async function sendPayrollReadyEmail(params: PayrollReadyEmailParams) {
  const resend = getResend();

  const { to, ownerName, orgName, periodEnd, employeeCount, totalAmountCents, eftFilename, eftFileContent } = params;
  const firstName = ownerName.split(" ")[0] || ownerName;
  const totalDollars = (totalAmountCents / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
  const periodLabel = new Date(periodEnd + "T12:00:00").toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });

  const body = `
    <h1>Payroll funds collected — submit to employees</h1>
    <p>Hi ${firstName},</p>
    <p>Stripe has confirmed the ACSS debit from <strong>${orgName}</strong>'s business account.
    The CPA 005 EFT file for your <strong>${periodLabel}</strong> payroll is attached to this email.</p>

    <div class="info-box">
      <p>
        <strong>Period ending:</strong> ${periodLabel}<br/>
        <strong>Employees:</strong> ${employeeCount}<br/>
        <strong>Total payout:</strong> ${totalDollars}
      </p>
    </div>

    <p style="font-weight:600; margin-bottom:8px;">Next steps — upload the EFT file to your bank:</p>
    <ul class="step-list">
      <li>
        <div class="step-num">1</div>
        <div>Save the attached <strong>${eftFilename}</strong> file to your computer.</div>
      </li>
      <li>
        <div class="step-num">2</div>
        <div>Log in to your bank's business portal (TD Payroll, RBC PayEdge, BMO Business Banking, Scotiabank Business, etc.).</div>
      </li>
      <li>
        <div class="step-num">3</div>
        <div>Navigate to <strong>Direct Deposit / EFT / Payroll</strong> and upload the file. Your bank may call this "EFT File Upload" or "ACH/CPA file".</div>
      </li>
      <li>
        <div class="step-num">4</div>
        <div>Confirm the batch. Employees will receive their funds in <strong>1–2 business days</strong>.</div>
      </li>
    </ul>

    <div class="cta-wrap">
      <a href="${APP_URL}/dashboard/payroll" class="cta">View pay run →</a>
    </div>

    <hr class="divider" />

    <div class="info-box">
      <p>💡 You can also download the EFT file at any time from the pay run page in Sky Payroll under
      <strong>Download EFT file</strong> in case the attachment is lost.</p>
    </div>

    <p style="font-size:0.88rem; color:#9a7450;">
      Questions? Reply to this email or reach us at <a href="mailto:${SUPPORT}" style="color:#8a4b26;">${SUPPORT}</a>.
    </p>
  `;

  const { error: sendErr } = await resend.emails.send({
    from: FROM,
    to,
    subject: `Action required: Upload payroll EFT file — ${orgName} (${periodLabel})`,
    html: shell(`Payroll EFT ready — ${orgName}`, body),
    attachments: [
      {
        filename: eftFilename,
        content: Buffer.from(eftFileContent, "utf-8").toString("base64"),
      },
    ],
  });

  if (sendErr) {
    throw new Error(`Resend rejected payroll ready email to ${to}: ${sendErr.message}`);
  }
}

// ─── Template: Payroll sent confirmation (fully automated via Sky Wire + Rotessa) ────

interface PayrollSentEmailParams {
  to: string;
  ownerName: string;
  orgName: string;
  periodEnd: string;       // "2026-10-31"
  employeeCount: number;
  totalAmountCents: number;
}

/**
 * Sent to the org owner after employee EFT credits are submitted to Rotessa.
 * Sky Wire has handled everything — no manual bank upload required.
 */
export async function sendPayrollSentEmail(params: PayrollSentEmailParams) {
  const resend = getResend();

  const { to, ownerName, orgName, periodEnd, employeeCount, totalAmountCents } = params;
  const firstName = ownerName.split(" ")[0] || ownerName;
  const totalDollars = (totalAmountCents / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
  const periodLabel = new Date(periodEnd + "T12:00:00").toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });

  const body = `
    <h1>Payroll sent ✓</h1>
    <p>Hi ${firstName},</p>
    <p>Your <strong>${periodLabel}</strong> payroll for <strong>${orgName}</strong> has been
    submitted to the banking network via Sky Wire. Direct deposits are on their way — no action needed from you.</p>

    <div class="info-box">
      <p>
        <strong>Period ending:</strong> ${periodLabel}<br/>
        <strong>Employees paid:</strong> ${employeeCount}<br/>
        <strong>Total disbursed:</strong> ${totalDollars}<br/>
        <strong>Expected arrival:</strong> 1–2 business days
      </p>
    </div>

    <p>Sky Wire submitted the EFT credits to the CPA banking network on your behalf.
    Your employees will see the deposit in their accounts within 1–2 business days — exactly as if
    you had uploaded a CPA 005 file manually, but without any of the steps.</p>

    <div class="cta-wrap">
      <a href="${APP_URL}/dashboard/payroll" class="cta">View pay run →</a>
    </div>

    <hr class="divider" />

    <p style="font-size:0.88rem; color:#9a7450;">
      Questions? Reply to this email or reach us at <a href="mailto:${SUPPORT}" style="color:#8a4b26;">${SUPPORT}</a>.
    </p>
  `;

  const { error: sendErr } = await resend.emails.send({
    from: FROM,
    to,
    subject: `Payroll sent — ${orgName} (${periodLabel})`,
    html: shell(`Payroll sent — ${orgName}`, body),
  });

  if (sendErr) {
    throw new Error(`Resend rejected payroll sent email to ${to}: ${sendErr.message}`);
  }
}

// ─── Support notification: new signup ─────────────────────────────────────────
/**
 * Notification to support@skyhealthtech.ca when a new Payroll organization is
 * created. Called after organization creation, so it also covers the direct
 * signup admin fast path that never reaches the auth callback.
 */
export async function sendSignupNotification(email: string, orgName?: string): Promise<void> {
  try {
    const resend = getResend();
    const time = new Date().toLocaleString("en-CA", { timeZone: "America/Vancouver" });
    const { error } = await resend.emails.send({
      from: FROM,
      to: SUPPORT,
      subject: `New Sky Payroll signup — ${orgName || email}`,
      html: shell(
        "New Sky Payroll signup",
        `<p>A new Sky Payroll organization was created.</p>
         <p><strong>Email:</strong> ${email}<br/>
            <strong>Organization:</strong> ${orgName || "—"}<br/>
            <strong>Time:</strong> ${time} PT<br/>
            <strong>Stage:</strong> 5-day preview (no subscription yet)</p>`,
      ),
    });
    if (error) console.error("[email] signup notification rejected:", error.message);
  } catch (err) {
    console.error("[email] signup notification failed:", err);
  }
}
