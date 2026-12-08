import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentOrg } from "../../../../lib/dal";
import { createClient } from "../../../../lib/supabase/server";
import {
  FieldEncryptionError,
  decryptField,
  decryptFieldOrNull,
  maskAccount,
  maskSin,
} from "../../../../lib/crypto/field-encryption";
import { canViewSensitiveFields } from "../../../../lib/sensitive-access";
import { EmployeeForm } from "../employee-form";
import { LinkAccountForm } from "./link-account-form";
import { UnlinkAccountForm } from "./unlink-account-form";
import { StripeConnectPanel } from "./stripe-connect-panel";

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  const { data: employee } = await supabase
    .from("employees")
    .select("id, organization_id, first_name, last_name, email, province, pay_type, hourly_rate, hours_per_period, annual_salary, eft_institution, eft_transit, eft_account, sin, start_date, address1, address2, user_id, stripe_account_id, stripe_onboarding_status")
    .eq("id", id)
    .maybeSingle();

  // Fetch Sky Wire credentials for this org (used by StripeConnectPanel client component)
  const { data: orgSettings } = await supabase
    .from("organizations")
    .select("skywire_api_key, skywire_endpoint")
    .eq("id", org.organizationId)
    .maybeSingle();

  if (!employee || employee.organization_id !== org.organizationId) {
    notFound();
  }

  // Sensitive fields are ciphertext in the database. Owner/admin get the
  // decrypted values (to edit); everyone else only ever receives a mask.
  const canViewSensitive = canViewSensitiveFields(org.role);
  const rawSin = employee.sin ?? null;
  const rawBank = {
    eft_institution: employee.eft_institution ?? null,
    eft_transit: employee.eft_transit ?? null,
    eft_account: employee.eft_account ?? null,
  };
  const hasBankOnFile = Boolean(rawBank.eft_institution || rawBank.eft_transit || rawBank.eft_account);

  const sinForMask = decryptFieldOrNull(rawSin);
  const accountForMask = decryptFieldOrNull(rawBank.eft_account);
  const masked = {
    sin: rawSin ? (sinForMask === null ? "Unavailable" : maskSin(sinForMask)) : "—",
    account: hasBankOnFile
      ? (accountForMask === null ? "Unavailable" : maskAccount(accountForMask))
      : "None on file",
    hasBank: hasBankOnFile,
  };

  let sensitiveLoaded = false;
  let sensitiveValues = {
    sin: null as string | null,
    eft_institution: null as string | null,
    eft_transit: null as string | null,
    eft_account: null as string | null,
  };

  if (canViewSensitive) {
    try {
      sensitiveValues = {
        sin: decryptField(rawSin),
        eft_institution: decryptField(rawBank.eft_institution),
        eft_transit: decryptField(rawBank.eft_transit),
        eft_account: decryptField(rawBank.eft_account),
      };
      sensitiveLoaded = true;
    } catch (error) {
      console.error(
        "[employee-edit] could not decrypt sensitive fields:",
        error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
      );
    }
  }

  return (
    <div className="page">
      <p className="page-sub">
        <Link href="/dashboard/employees">← Employees</Link>
      </p>
      <h1>
        Edit {employee.first_name} {employee.last_name}
      </h1>

      <div style={{ marginBottom: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link
          href={`/dashboard/employees/${id}/roe`}
          style={{
            display: "inline-block",
            padding: "8px 16px",
            background: "var(--paper-sunken)",
            border: "1px solid var(--line)",
            borderRadius: "var(--radius)",
            fontSize: "0.85rem",
            fontWeight: 600,
            color: "var(--brand-strong)",
            textDecoration: "none",
          }}
        >
          Issue Record of Employment (ROE) →
        </Link>
        <Link
          href={`/dashboard/employees/${id}/td1`}
          style={{
            display: "inline-block",
            padding: "8px 16px",
            background: "var(--paper-sunken)",
            border: "1px solid var(--line)",
            borderRadius: "var(--radius)",
            fontSize: "0.85rem",
            fontWeight: 600,
            color: "var(--brand-strong)",
            textDecoration: "none",
          }}
        >
          TD1 Tax Credits Return →
        </Link>
      </div>

      <div className="panel">
        <div className="panel-body">
          <EmployeeForm
            canEditSensitive={canViewSensitive}
            sensitiveLoaded={sensitiveLoaded}
            masked={masked}
            existing={{
              id: employee.id,
              first_name: employee.first_name,
              last_name: employee.last_name,
              email: employee.email,
              province: employee.province,
              pay_type: employee.pay_type as "hourly" | "salary",
              hourly_rate: Number(employee.hourly_rate),
              hours_per_period: Number(employee.hours_per_period),
              annual_salary: Number(employee.annual_salary),
              eft_institution: sensitiveValues.eft_institution,
              eft_transit: sensitiveValues.eft_transit,
              eft_account: sensitiveValues.eft_account,
              sin: sensitiveValues.sin,
              start_date: (employee as { start_date?: string | null }).start_date ?? null,
              address1: (employee as { address1?: string | null }).address1 ?? null,
              address2: (employee as { address2?: string | null }).address2 ?? null,
            }}
          />
        </div>
      </div>
      {/* Stripe Connect — instant payroll direct deposit */}
      {(org.role === "owner" || org.role === "admin") && orgSettings?.skywire_api_key && (
        <StripeConnectPanel
          employeeId={id}
          employeeName={`${employee.first_name} ${employee.last_name}`}
          employeeEmail={(employee as any).email ?? null}
          stripeAccountId={(employee as any).stripe_account_id ?? null}
          stripeOnboardingStatus={(employee as any).stripe_onboarding_status ?? null}
          skyWireApiKey={orgSettings.skywire_api_key}
          skyWireEndpoint={orgSettings.skywire_endpoint ?? "https://wire.skyhealthtech.ca"}
        />
      )}

      {/* Link Sky Payroll account — so employee can clock in/out */}
      {(org.role === "owner" || org.role === "admin") && (
        <div className="panel" style={{ marginTop: 24 }}>
          <div className="panel-head">
            <h3>Sky Payroll account (clock in / clock out)</h3>
          </div>
          <div className="panel-body">
            {(employee as any).user_id ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ color: "var(--success)", fontSize: "0.9rem", fontWeight: 600 }}>
                    ✓ Account linked
                  </span>
                  <span style={{ color: "var(--ink-soft)", fontSize: "0.85rem" }}>
                    — linked to <strong>{employee.email}</strong>
                  </span>
                </div>
                <p style={{ color: "var(--ink-soft)", fontSize: "0.83rem", marginTop: 8, marginBottom: 0 }}>
                  If this is incorrect (e.g. a shared-computer mixup), use the button below to unlink
                  and re-enter the right email address.
                </p>
                <UnlinkAccountForm employeeId={id} />
              </>
            ) : (
              <>
                <p style={{ color: "var(--ink-soft)", fontSize: "0.88rem", marginBottom: 16 }}>
                  Once {employee.first_name} signs up at <strong>payroll.skyhealthtech.ca/signup</strong>,
                  enter their email below to link their login to this employee record.
                  They will then see the clock in/out button on the Time page.
                </p>
                <LinkAccountForm employeeId={id} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
