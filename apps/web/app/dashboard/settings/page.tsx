import { requireCurrentOrg } from "../../../lib/dal";
import { createClient } from "../../../lib/supabase/server";
import { REMITTER_TYPES } from "../../../lib/remitter-types";
import { FieldEncryptionError, decryptField, decryptFieldOrNull } from "../../../lib/crypto/field-encryption";
import { RemitterTypeForm, PayFrequencyForm, BusinessNameForm, EftSettingsForm, CraAccountForm, GeoFenceForm, type EftDefaults } from "./settings-form";
import { BillingPanel } from "./billing-panel";
import { ReferralCard } from "./referral-card";

const PAY_FREQ_LABELS: Record<string, string> = {
  weekly: "Weekly (52×/yr)",
  biweekly: "Bi-weekly (26×/yr)",
  semimonthly: "Semi-monthly (24×/yr)",
  monthly: "Monthly (12×/yr)",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const params = await searchParams;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: orgRow } = await supabase
    .from("organizations")
    .select("eft_institution, eft_transit, eft_account, eft_short_name, cra_payroll_account, stripe_customer_id, plan, plan_status, trial_ends_at, created_at, geo_fence_enabled, geo_fence_lat, geo_fence_lng, geo_fence_radius_m")
    .eq("id", org.organizationId)
    .maybeSingle();

  const canEdit = org.role === "owner" || org.role === "admin";
  const isOwner = org.role === "owner";
  const currentRemitter = REMITTER_TYPES.find((t) => t.value === org.remitterType);

  const rawCraAccount = (orgRow as { cra_payroll_account?: string | null } | null)?.cra_payroll_account ?? null;

  // Bank / CRA values are stored encrypted. Decrypt only for the editor form
  // (owner/admin). If decryption fails we show an error instead of a blank
  // form — otherwise saving would overwrite a readable record with nulls.
  let eftValues: EftDefaults = {
    eft_institution: null,
    eft_transit: null,
    eft_account: null,
    eft_short_name: orgRow?.eft_short_name ?? null,
  };
  let craAccount: string | null = null;
  let sensitiveReadError = false;

  if (canEdit) {
    try {
      craAccount = decryptField(rawCraAccount);
      eftValues = {
        eft_institution: decryptField(orgRow?.eft_institution ?? null),
        eft_transit: decryptField(orgRow?.eft_transit ?? null),
        eft_account: decryptField(orgRow?.eft_account ?? null),
        eft_short_name: orgRow?.eft_short_name ?? null,
      };
    } catch (error) {
      console.error(
        "[settings] could not decrypt sensitive organization fields:",
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
      sensitiveReadError = true;
    }
  } else {
    // Non-editors can see the CRA business account (it is an organization
    // identifier, not personal data) but not bank details.
    craAccount = decryptFieldOrNull(rawCraAccount);
  }
  const craAccountDisplay = canEdit
    ? craAccount
    : rawCraAccount
      ? (craAccount ?? "Unavailable — decryption failed")
      : null;

  return (
    <div className="page">
      <h1>Organization settings</h1>
      <p className="page-sub">{org.organizationName}</p>

      {/* Business name — owner only */}
      <div className="panel">
        <div className="panel-head">
          <h3>Business name</h3>
        </div>
        <div className="panel-body">
          {isOwner ? (
            <BusinessNameForm current={org.organizationName} />
          ) : (
            <p style={{ color: "var(--ink-soft)", fontSize: "0.92rem" }}>
              <strong>{org.organizationName}</strong> — only the owner can rename the business.
            </p>
          )}
        </div>
      </div>

      {/* Pay frequency */}
      <div className="panel">
        <div className="panel-head">
          <h3>Pay frequency</h3>
        </div>
        <div className="panel-body">
          <p style={{ marginBottom: 16, fontSize: "0.92rem", color: "var(--ink-soft)" }}>
            How often you pay your employees. This determines suggested pay period dates when you start a new run.
          </p>
          {canEdit ? (
            <PayFrequencyForm current={org.payFrequency} />
          ) : (
            <p style={{ color: "var(--ink-soft)", fontSize: "0.92rem" }}>
              Currently set to <strong>{PAY_FREQ_LABELS[org.payFrequency] ?? org.payFrequency}</strong>.
              Only an owner or admin can change this.
            </p>
          )}
        </div>
      </div>

      {/* CRA remitter type */}
      <div className="panel">
        <div className="panel-head">
          <h3>CRA remitter type</h3>
        </div>
        <div className="panel-body">
          <p style={{ marginBottom: 16, fontSize: "0.92rem", color: "var(--ink-soft)" }}>
            This controls how often {org.organizationName} owes CRA and when each remittance is due, on the{" "}
            <a href="/dashboard/remittances">Remittances</a> page. CRA assigns this based on your average
            monthly withholding two calendar years back — check a recent PD7A statement or CRA My Business
            Account if you&apos;re not sure which applies.
          </p>
          {canEdit ? (
            <RemitterTypeForm current={org.remitterType} />
          ) : (
            <p style={{ color: "var(--ink-soft)", fontSize: "0.92rem" }}>
              Currently set to <strong>{currentRemitter?.label ?? "Regular"}</strong>.
              Only an owner or admin can change this.
            </p>
          )}
        </div>
      </div>

      {/* CRA Payroll Account Number */}
      <div className="panel">
        <div className="panel-head">
          <h3>CRA payroll account number</h3>
        </div>
        <div className="panel-body">
          {canEdit ? (
            sensitiveReadError ? (
              <p className="auth-error">
                The saved CRA payroll account could not be decrypted. Check the server&apos;s
                PAYROLL_ENCRYPTION_KEY before saving — nothing was changed.
              </p>
            ) : (
              <CraAccountForm current={craAccount} />
            )
          ) : (
            <p style={{ color: "var(--ink-soft)", fontSize: "0.92rem" }}>
              {craAccountDisplay
                ? <>CRA account: <strong style={{ fontFamily: "var(--font-mono)" }}>{craAccountDisplay}</strong></>
                : "Not set — only an owner or admin can add this."}
            </p>
          )}
        </div>
        <p className="panel-footnote">
          Your 15-character CRA payroll program account number (format: 123456789 RP0001). It appears on
          remittance summaries and is what you reference when paying CRA through your bank or My Business Account.
        </p>
      </div>

      {/* EFT / Direct deposit originator settings */}
      <div className="panel">
        <div className="panel-head">
          <h3>Direct deposit (EFT) — your business banking</h3>
        </div>
        <div className="panel-body">
          {canEdit ? (
            sensitiveReadError ? (
              <p className="auth-error">
                The saved direct-deposit banking details could not be decrypted. Check the server&apos;s
                PAYROLL_ENCRYPTION_KEY before saving — nothing was changed.
              </p>
            ) : (
              <EftSettingsForm current={eftValues} />
            )
          ) : (
            <p style={{ color: "var(--ink-soft)", fontSize: "0.92rem" }}>
              EFT banking details can only be updated by an owner or admin.
            </p>
          )}
        </div>
        <p className="panel-footnote">
          These details go into the header of every CPA 005 EFT file you download from an approved pay run.
          You&apos;ll upload that file to your bank&apos;s business portal to pay employees by direct deposit.
          Your bank may also call this &ldquo;ACH origination&rdquo; or &ldquo;payroll file upload.&rdquo;
        </p>
      </div>

      {/* Geofence clock-in */}
      <div className="panel">
        <div className="panel-head">
          <h3>Geofence clock-in / clock-out</h3>
        </div>
        <div className="panel-body">
          {canEdit ? (
            <GeoFenceForm
              current={{
                geo_fence_enabled:  (orgRow as any)?.geo_fence_enabled  ?? false,
                geo_fence_lat:      (orgRow as any)?.geo_fence_lat       ?? null,
                geo_fence_lng:      (orgRow as any)?.geo_fence_lng       ?? null,
                geo_fence_radius_m: (orgRow as any)?.geo_fence_radius_m  ?? 200,
              }}
            />
          ) : (
            <p style={{ color: "var(--ink-soft)", fontSize: "0.92rem" }}>
              {(orgRow as any)?.geo_fence_enabled
                ? `Geofence is active — employees must be within ${(orgRow as any)?.geo_fence_radius_m ?? 200} m of the configured location to clock in or out.`
                : "Geofence is not enabled. Only owners and admins can configure this."}
            </p>
          )}
        </div>
        <p className="panel-footnote">
          When enabled, employees must be within the allowed radius of your clinic coordinates to clock in or out.
          Location is verified server-side — it cannot be spoofed by the browser.
        </p>
      </div>

      {/* Billing & Subscription */}
      {isOwner && (
        <div className="panel">
          <div className="panel-head">
            <h3>Billing &amp; subscription</h3>
          </div>
          <div className="panel-body">
            <BillingPanel
              plan={(orgRow as any)?.plan ?? "free"}
              planStatus={(orgRow as any)?.plan_status ?? "trialing"}
              trialEndsAt={
                (orgRow as any)?.trial_ends_at
                  ?? ((orgRow as any)?.created_at
                    ? new Date(new Date((orgRow as any).created_at).getTime() + 5 * 86_400_000).toISOString()
                    : null)
              }
              hasCustomer={!!(orgRow as any)?.stripe_customer_id}
              isOwner={isOwner}
              showExpiredBanner={params.expired === "1"}
            />
          </div>
          <p className="panel-footnote">
            Payments are processed securely by Stripe. Sky Payroll never stores card details.
          </p>
        </div>
      )}

      {/* Referral program — owners only */}
      {isOwner && (
        <div className="panel">
          <div className="panel-head">
            <h3>Refer a colleague</h3>
            <span style={{ fontSize: "0.78rem", background: "linear-gradient(135deg, var(--brand), var(--brand-strong))", color: "#fff", padding: "2px 10px", borderRadius: 20, fontWeight: 600 }}>
              +30 days free
            </span>
          </div>
          <div className="panel-body">
            <ReferralCard />
          </div>
        </div>
      )}

      {/* Role info */}
      <div className="panel">
        <div className="panel-head">
          <h3>Your role</h3>
        </div>
        <div className="panel-body">
          <div style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "14px 16px",
            background: "var(--paper-sunken)", borderRadius: "var(--radius)",
            border: "1px solid var(--line)"
          }}>
            <div style={{
              width: 38, height: 38, borderRadius: "50%",
              background: "linear-gradient(135deg, var(--brand) 0%, var(--gold) 100%)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#fff", fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "0.95rem",
              flexShrink: 0
            }}>
              {org.role[0].toUpperCase()}
            </div>
            <div>
              <div style={{ fontWeight: 700, textTransform: "capitalize" }}>{org.role}</div>
              <div style={{ fontSize: "0.82rem", color: "var(--ink-faint)" }}>
                {org.role === "owner" && "Full access — can manage employees, run payroll, and change all settings."}
                {org.role === "admin" && "Can manage employees, run payroll, and update most settings."}
                {org.role === "bookkeeper" && "Read access to payroll data and reports."}
                {org.role === "employee" && "Can view their own pay stubs."}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
