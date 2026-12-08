"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "../supabase/server";
import { requireCurrentOrg } from "../dal";
import { FieldEncryptionError, encryptField } from "../crypto/field-encryption";
import { encryptBankColumns } from "../sensitive-fields";
import { canManageSensitiveFields } from "../sensitive-access";

export interface EmployeeFormState {
  error?: string;
}

const ENCRYPTION_UNAVAILABLE_MESSAGE =
  "Sensitive fields could not be encrypted because the server's PAYROLL_ENCRYPTION_KEY is missing or invalid. " +
  "Nothing was saved. Ask an administrator to configure it (see docs/field-encryption.md).";

/**
 * Sensitive values are only accepted from owner/admin, and only when the edit
 * form actually rendered decrypted inputs (`sensitive_present=1`). That marker
 * is absent when decryption failed, so a partially unreadable record can never
 * be overwritten with blanks by simply saving the form.
 */
function validateSensitiveFields(fields: ReturnType<typeof readEmployeeFields>): string | null {
  if (fields.sin && !/^\d{9}$/.test(fields.sin)) {
    return "SIN must be exactly 9 digits.";
  }
  if (fields.eft_institution && !/^\d{3}$/.test(fields.eft_institution)) {
    return "Institution number must be exactly 3 digits.";
  }
  if (fields.eft_transit && !/^\d{5}$/.test(fields.eft_transit)) {
    return "Transit number must be exactly 5 digits.";
  }
  if (fields.eft_account && !/^\d{1,12}$/.test(fields.eft_account)) {
    return "Account number must be 1–12 digits.";
  }
  return null;
}

/**
 * Encrypt SIN + bank columns for a write. Throws `FieldEncryptionError` when
 * the key is missing (production) — callers convert that into a user-facing
 * error instead of letting the write proceed in plaintext.
 */
function encryptSensitiveColumns(fields: ReturnType<typeof readEmployeeFields>) {
  return {
    ...encryptBankColumns({
      institution: fields.eft_institution,
      transit: fields.eft_transit,
      account: fields.eft_account,
    }),
    sin: encryptField(fields.sin),
  };
}

function encryptionErrorState(error: unknown): EmployeeFormState {
  console.error(
    "[employees] sensitive field encryption failed:",
    error instanceof FieldEncryptionError ? error.code : "UNKNOWN",
  );
  return { error: ENCRYPTION_UNAVAILABLE_MESSAGE };
}

/**
 * Salary can be entered either as an annual figure or as a monthly one
 * (converted to annual for storage — the DB and the calc engine only ever
 * deal in annual_salary). `salary_period` is a transient form field, never
 * persisted; whichever way the number was typed, it lands in the same
 * column.
 */
function resolveAnnualSalary(formData: FormData): number {
  const raw = parseFloat(String(formData.get("salary_amount") ?? "0")) || 0;
  const period = String(formData.get("salary_period") ?? "annual");
  return period === "monthly" ? Math.round(raw * 12 * 100) / 100 : raw;
}

function readEmployeeFields(formData: FormData) {
  return {
    first_name: String(formData.get("first_name") ?? "").trim(),
    last_name: String(formData.get("last_name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    province: String(formData.get("province") ?? "ON"),
    pay_type: String(formData.get("pay_type") ?? "hourly"),
    hourly_rate: parseFloat(String(formData.get("hourly_rate") ?? "0")) || 0,
    hours_per_period: parseFloat(String(formData.get("hours_per_period") ?? "0")) || 0,
    annual_salary: resolveAnnualSalary(formData),
    // Direct deposit / EFT banking info (optional — only required when generating EFT files)
    eft_institution: String(formData.get("eft_institution") ?? "").trim() || null,
    eft_transit: String(formData.get("eft_transit") ?? "").trim() || null,
    eft_account: String(formData.get("eft_account") ?? "").trim() || null,
    // T4 / ROE required fields
    sin:        String(formData.get("sin") ?? "").replace(/\D/g, "").slice(0, 9) || null,
    start_date: String(formData.get("start_date") ?? "").trim() || null,
    address1:   String(formData.get("address1") ?? "").trim() || null,
    address2:   String(formData.get("address2") ?? "").trim() || null,
    /**
     * Hidden marker rendered only when the server successfully decrypted the
     * existing sensitive fields. Absent → leave the columns untouched.
     */
    hasSensitiveInput: formData.get("sensitive_present") === "1",
  };
}

export async function addEmployee(_prevState: EmployeeFormState, formData: FormData): Promise<EmployeeFormState> {
  const org = await requireCurrentOrg();
  const fields = readEmployeeFields(formData);
  const canManageSensitive = canManageSensitiveFields(org.role);

  if (!fields.first_name || !fields.last_name) {
    return { error: "First and last name are required." };
  }

  if (canManageSensitive) {
    const sensitiveError = validateSensitiveFields(fields);
    if (sensitiveError) return { error: sensitiveError };
  }

  // Non-owner/admin can still add basic employee records, but sensitive
  // columns start empty — an owner/admin fills them in later. This avoids a
  // bookkeeper writing values they are not allowed to read back.
  let sensitiveColumns: {
    sin: string | null;
    eft_institution: string | null;
    eft_transit: string | null;
    eft_account: string | null;
  };
  if (canManageSensitive) {
    try {
      sensitiveColumns = encryptSensitiveColumns(fields);
    } catch (error) {
      return encryptionErrorState(error);
    }
  } else {
    sensitiveColumns = {
      sin: null,
      eft_institution: null,
      eft_transit: null,
      eft_account: null,
    };
  }

  // RLS double-checks organization_id server-side regardless of what's
  // sent here — this insert would be rejected for any org the caller
  // isn't a member of, even if someone tampered with the request.
  const supabase = await createClient();
  const { error } = await supabase.from("employees").insert({
    organization_id: org.organizationId,
    first_name: fields.first_name,
    last_name: fields.last_name,
    email: fields.email || null,
    province: fields.province,
    pay_type: fields.pay_type,
    hourly_rate: fields.hourly_rate,
    hours_per_period: fields.hours_per_period,
    annual_salary: fields.annual_salary,
    ...sensitiveColumns,
    start_date: fields.start_date,
    address1: fields.address1,
    address2: fields.address2,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/dashboard/employees");
  return {};
}

export async function updateEmployee(
  employeeId: string,
  _prevState: EmployeeFormState,
  formData: FormData,
): Promise<EmployeeFormState> {
  const org = await requireCurrentOrg();
  const fields = readEmployeeFields(formData);

  if (!fields.first_name || !fields.last_name) {
    return { error: "First and last name are required." };
  }

  // Only owner/admin write sensitive columns, and only when the form actually
  // had decrypted values to edit. Otherwise the update object omits them
  // entirely, preserving what is stored.
  const includeSensitive = canManageSensitiveFields(org.role) && fields.hasSensitiveInput;

  if (includeSensitive) {
    const sensitiveError = validateSensitiveFields(fields);
    if (sensitiveError) return { error: sensitiveError };
  }

  let sensitiveColumns: {
    sin: string | null;
    eft_institution: string | null;
    eft_transit: string | null;
    eft_account: string | null;
  } | null = null;
  if (includeSensitive) {
    try {
      sensitiveColumns = encryptSensitiveColumns(fields);
    } catch (error) {
      return encryptionErrorState(error);
    }
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("employees")
    .update({
      first_name: fields.first_name,
      last_name: fields.last_name,
      email: fields.email || null,
      province: fields.province,
      pay_type: fields.pay_type,
      hourly_rate: fields.hourly_rate,
      hours_per_period: fields.hours_per_period,
      annual_salary: fields.annual_salary,
      ...(sensitiveColumns ?? {}),
      start_date: fields.start_date,
      address1: fields.address1,
      address2: fields.address2,
    })
    .eq("id", employeeId)
    .eq("organization_id", org.organizationId);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/dashboard/employees");
  redirect("/dashboard/employees");
}

export async function setEmployeeStatus(employeeId: string, status: "active" | "inactive") {
  await requireCurrentOrg();
  const supabase = await createClient();
  await supabase.from("employees").update({ status }).eq("id", employeeId);
  revalidatePath("/dashboard/employees");
}

export async function deleteEmployee(employeeId: string): Promise<{ error?: string }> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();

  // Block deletion if this employee has any pay run lines (payroll history)
  const { count } = await supabase
    .from("pay_run_lines")
    .select("id", { count: "exact", head: true })
    .eq("employee_id", employeeId);

  if (count && count > 0) {
    return { error: "This employee has payroll history — deactivate them instead of deleting." };
  }

  const { error } = await supabase
    .from("employees")
    .delete()
    .eq("id", employeeId)
    .eq("organization_id", org.organizationId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard/employees");
  return {};
}

export async function linkMyAccount(employeeId: string): Promise<{ error?: string }> {
  const org = await requireCurrentOrg();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { error } = await supabase
    .from("employees")
    .update({ user_id: user.id })
    .eq("id", employeeId)
    .eq("organization_id", org.organizationId);

  if (error) return { error: error.message };
  revalidatePath("/dashboard/time");
  return {};
}
