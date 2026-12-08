import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentOrg } from "../../lib/dal";
import { createClient } from "../../lib/supabase/server";
import { PaycheckPreview } from "./paycheck-preview";
import { StripeSetupBanner } from "./stripe-setup-banner";
import { Welcome } from "./welcome";
import { AssistantButton } from "./assistant-card";

function money(n: number) {
  return Number(n || 0).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

function shortDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (name === "users") return <svg {...common}><path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16.5 3.13a4 4 0 0 1 0 7.75" /></svg>;
  if (name === "pay") return <svg {...common}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M6 12h.01M18 12h.01" /></svg>;
  if (name === "clock") return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>;
  if (name === "coins") return <svg {...common}><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v5c0 1.7 3.6 3 8 3s8-1.3 8-3V6" /><path d="M4 11v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5" /></svg>;
  if (name === "arrow") return <svg {...common}><path d="M7 17 17 7M8 7h9v9" /></svg>;
  if (name === "spark") return <svg {...common}><path d="m12 3 1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8L12 3Z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" /></svg>;
  if (name === "report") return <svg {...common}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 17v-4M12 17v-7M16 17v-2" /></svg>;
  return null;
}

export default async function DashboardPage() {
  const org = await getCurrentOrg();

  // Pure employees (no admin/owner membership) have their own portal.
  if (org?.role === "employee") {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: adminMembership } = await supabase
      .from("memberships")
      .select("role")
      .eq("user_id", user?.id)
      .in("role", ["owner", "admin", "bookkeeper"])
      .maybeSingle();
    if (!adminMembership) redirect("/employee");
  }

  if (!org) {
    return (
      <div className="page">
        <div className="setup-card">
          <img src="/icon-payroll-192.png" alt="" className="auth-card-mark" width={40} height={40} style={{ margin: "0 auto 14px", display: "block" }} />
          <h2>Set up your business</h2>
          <p className="page-sub" style={{ margin: "0 auto 20px", maxWidth: 380 }}>
            You&apos;re signed in, but you haven&apos;t added your business yet. Add it whenever you&apos;re ready
            and you&apos;ll be able to add employees and run payroll.
          </p>
          <Link href="/onboarding" className="btn-primary" style={{ display: "inline-flex", width: "auto", paddingLeft: 24, paddingRight: 24 }}>
            Set up now →
          </Link>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [orgRowRes, employeeRes, payRunRes, draftRes, remittanceRes, timeRes, meRes] = await Promise.all([
    supabase
      .from("organizations")
      .select("plan, plan_status, trial_ends_at, created_at, stripe_customer_id")
      .eq("id", org.organizationId)
      .maybeSingle(),
    supabase
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.organizationId)
      .eq("status", "active"),
    supabase
      .from("pay_runs")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.organizationId)
      .in("status", ["approved", "paid"]),
    supabase
      .from("pay_runs")
      .select("id, period_start, period_end, status")
      .eq("organization_id", org.organizationId)
      .eq("status", "draft")
      .maybeSingle(),
    supabase
      .from("remittances")
      .select("amount_owed, due_date, status")
      .eq("organization_id", org.organizationId)
      .eq("status", "owed")
      .order("due_date", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("time_entries")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.organizationId)
      .is("approved_at", null)
      .not("clocked_out_at", "is", null),
    supabase
      .from("employees")
      .select("first_name")
      .eq("organization_id", org.organizationId)
      .eq("user_id", user?.id)
      .maybeSingle(),
  ]);

  const orgRow = orgRowRes.data as any;
  const plan = orgRow?.plan ?? "free";
  const planStatus = orgRow?.plan_status ?? "active";
  const trialEndsAt = orgRow?.trial_ends_at ?? null;
  const hasStripe = !!orgRow?.stripe_customer_id;
  const isOwner = org.role === "owner";
  const employeeCount = employeeRes.count ?? 0;
  const payRunCount = payRunRes.count ?? 0;
  const draftRun = draftRes.data as any;
  const remittance = remittanceRes.data as any;
  const pendingTime = timeRes.count ?? 0;
  const payFrequency = (org as any).payFrequency ?? "payroll";
  const orgCreatedAt = orgRow?.created_at ? new Date(orgRow.created_at) : null;
  const effectiveTrialEnd = orgRow?.trial_ends_at
    ? new Date(orgRow.trial_ends_at)
    : (orgCreatedAt ? new Date(orgCreatedAt.getTime() + 5 * 86_400_000) : null);
  const accessLocked = planStatus !== "active" && !(planStatus === "trialing" && effectiveTrialEnd && effectiveTrialEnd.getTime() > Date.now());
  const metaName = (user?.user_metadata?.first_name as string | undefined)
    ?? ((user?.user_metadata?.full_name as string | undefined) ?? "").split(" ")[0]
    ?? "";
  const firstName = ((meRes.data as any)?.first_name as string | undefined) || metaName || "";

  return (
    <div className="page">
      <Welcome email={user?.email ?? ""} firstName={firstName} />

      {accessLocked && (
        <div style={{ marginBottom: 18, padding: "14px 18px", borderRadius: 16, border: "1px solid rgba(180,83,9,.28)", background: "rgba(180,83,9,.06)", display: "flex", alignItems: "flex-start", gap: 12 }}>
          <span style={{ fontSize: 20 }}>🔒</span>
          <div style={{ fontSize: 13, lineHeight: 1.55 }}>
            <strong style={{ color: "var(--gold-strong)" }}>Your preview or trial has ended.</strong>{" "}
            Dashboard and billing remain available; payroll, employees, time and reports are locked until you choose a plan.
            <div style={{ marginTop: 6 }}>
              <Link href="/dashboard/settings" className="btn-primary btn-sm" style={{ width: "auto", display: "inline-flex" }}>Choose a plan</Link>
            </div>
          </div>
        </div>
      )}

      <section className="hero-card">
        <div className="hero-copy">
          <div className="hero-kicker">Give to Caesar. Give to Paul.</div>
          <h2 className="hero-headline">
            Every payday,<br /><em>on your terms.</em>
          </h2>
          <p className="hero-lede">
            Canadian payroll, CRA remittances and T4s — one calm place for {org.organizationName}.
          </p>
          <div className="hero-ctas">
            <Link href="/dashboard/payroll" className="btn-primary">
              {draftRun ? "Continue draft run" : "Run payroll"} <Icon name="arrow" size={14} />
            </Link>
            <Link href="/dashboard/employees" className="btn-ghost">
              Add employee
            </Link>
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <div className="hero-stat-label">Team</div>
              <div className="hero-stat-value">{employeeCount} active</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label">Pay runs</div>
              <div className="hero-stat-value gold">{payRunCount} runs</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label">Schedule</div>
              <div className="hero-stat-value" style={{ textTransform: "capitalize" }}>{payFrequency}</div>
            </div>
          </div>
        </div>

        <div className="hero-visual">
          <div className="payslip">
            <div className="payslip-top">
              <span className="payslip-brand">Sky Payroll</span>
              <span className="payslip-badge">CRA-ready</span>
            </div>
            <div className="payslip-label">Next remittance</div>
            <div className="payslip-amount">{money(remittance?.amount_owed ?? 0)}</div>
            <div className="payslip-lines">
              <div className="payslip-line">
                <span>Due date</span>
                <span>{shortDate(remittance?.due_date)}</span>
              </div>
              <div className="payslip-line">
                <span>Employees</span>
                <span>{employeeCount}</span>
              </div>
              <div className="payslip-line">
                <span>Draft run</span>
                <span>{draftRun ? "In progress" : "None"}</span>
              </div>
              <div className="payslip-line net">
                <span>Status</span>
                <span>{remittance ? "Owing" : "All clear"}</span>
              </div>
            </div>
            <div className="payslip-foot">
              <span>{org.organizationName}</span>
              <span>CAD</span>
            </div>
          </div>
        </div>
      </section>

      <StripeSetupBanner
        plan={plan}
        planStatus={planStatus}
        trialEndsAt={trialEndsAt}
        hasStripe={hasStripe}
        isOwner={isOwner}
        payRunDone={payRunCount > 0}
      />

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-icon"><Icon name="users" /></div>
          <div className="stat-label">Active employees</div>
          <div className="stat-value">{employeeCount}</div>
          <div className="stat-sub"><Link href="/dashboard/employees" className="kpi-link">Manage team →</Link></div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><Icon name="pay" /></div>
          <div className="stat-label">Pay runs completed</div>
          <div className="stat-value">{payRunCount}</div>
          <div className="stat-sub">
            <Link href="/dashboard/payroll" className="kpi-link">
              {draftRun ? "Continue draft →" : "Run payroll →"}
            </Link>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><Icon name="clock" /></div>
          <div className="stat-label">Time to approve</div>
          <div className="stat-value">{pendingTime}</div>
          <div className="stat-sub"><Link href="/dashboard/time" className="kpi-link">Review timesheets →</Link></div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><Icon name="coins" /></div>
          <div className="stat-label">Next CRA remittance</div>
          <div className={`stat-value${remittance ? " warm" : ""}`}>
            {remittance ? money(remittance.amount_owed) : "—"}
          </div>
          <div className="stat-sub">
            {remittance ? `Due ${shortDate(remittance.due_date)}` : "Nothing owing"}
          </div>
        </div>
      </div>

      <div className="dash-grid">
        <PaycheckPreview />

        <div className="dash-stack">
          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="panel-head">
              <div>
                <h3>Quick actions</h3>
                <p>Everything for today, one tap away.</p>
              </div>
            </div>
            <div className="panel-body">
              <div className="action-grid">
                <Link href="/dashboard/payroll" className="action-tile tile-coffee">
                  <span className="action-icon"><Icon name="pay" /></span>
                  <span>
                    <span className="action-tile-label">Run payroll</span>
                    <span className="action-tile-desc">Start or continue</span>
                  </span>
                  <span className="action-arrow"><Icon name="arrow" size={13} /></span>
                </Link>
                <Link href="/dashboard/employees" className="action-tile tile-gold">
                  <span className="action-icon"><Icon name="users" /></span>
                  <span>
                    <span className="action-tile-label">Add employee</span>
                    <span className="action-tile-desc">Grow the team</span>
                  </span>
                  <span className="action-arrow"><Icon name="arrow" size={13} /></span>
                </Link>
                <Link href="/dashboard/time" className="action-tile tile-sage">
                  <span className="action-icon"><Icon name="clock" /></span>
                  <span>
                    <span className="action-tile-label">Time clock</span>
                    <span className="action-tile-desc">{pendingTime} awaiting approval</span>
                  </span>
                  <span className="action-arrow"><Icon name="arrow" size={13} /></span>
                </Link>
                <Link href="/dashboard/reports" className="action-tile tile-peach">
                  <span className="action-icon"><Icon name="report" /></span>
                  <span>
                    <span className="action-tile-label">Reports</span>
                    <span className="action-tile-desc">T4 · RL-1 · CRA</span>
                  </span>
                  <span className="action-arrow"><Icon name="arrow" size={13} /></span>
                </Link>
              </div>
            </div>
          </div>

          <div className="assistant-card">
            <div className="assistant-kicker"><Icon name="spark" size={11} /> Payroll AI</div>
            <div className="assistant-title">Ask about deductions, T4s or CRA dates.</div>
            <div className="assistant-text">
              Get a plain-English answer from your own payroll data — no hold music.
            </div>
            <AssistantButton />
          </div>
        </div>
      </div>
    </div>
  );
}
