"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "../supabase/server";
import { requireCurrentOrg } from "../dal";

export interface Td1FormState {
  error?: string;
  success?: boolean;
}

const CURRENT_YEAR = new Date().getFullYear();

export async function saveTd1(
  _prevState: Td1FormState,
  formData: FormData,
): Promise<Td1FormState> {
  const org = await requireCurrentOrg();
  if (org.role !== "owner" && org.role !== "admin" && org.role !== "bookkeeper") {
    return { error: "Only owners, admins, and bookkeepers can save TD1 forms." };
  }

  const employeeId = String(formData.get("employee_id") ?? "").trim();
  if (!employeeId) return { error: "Employee ID required." };

  const taxYear = Number(formData.get("tax_year") ?? CURRENT_YEAR);
  const formType = String(formData.get("form_type") ?? "federal");
  const province = formData.get("province") ? String(formData.get("province")) : null;

  const num = (name: string) => {
    const v = Number(formData.get(name) ?? 0);
    return isNaN(v) ? 0 : Math.max(0, v);
  };

  const claimExemption = formData.get("claim_exemption") === "true";

  const supabase = await createClient();

  // Verify employee belongs to this org
  const { data: emp } = await supabase
    .from("employees")
    .select("id")
    .eq("id", employeeId)
    .eq("organization_id", org.organizationId)
    .maybeSingle();
  if (!emp) return { error: "Employee not found." };

  const payload = {
    organization_id:          org.organizationId,
    employee_id:              employeeId,
    tax_year:                 taxYear,
    form_type:                formType,
    province:                 province,
    basic_personal:           num("basic_personal"),
    age_amount:               num("age_amount"),
    pension_income:           num("pension_income"),
    tuition_amount:           num("tuition_amount"),
    disability_amount:        num("disability_amount"),
    spouse_amount:            num("spouse_amount"),
    eligible_dependant:       num("eligible_dependant"),
    caregiver_infirm_children:num("caregiver_infirm_children"),
    caregiver_spouse:         num("caregiver_spouse"),
    caregiver_dependant:      num("caregiver_dependant"),
    transferred_spouse:       num("transferred_spouse"),
    transferred_dependant:    num("transferred_dependant"),
    additional_tax:           num("additional_tax"),
    claim_exemption:          claimExemption,
    exemption_reason:         claimExemption ? String(formData.get("exemption_reason") ?? "").trim() : null,
    signed_by_name:           String(formData.get("signed_by_name") ?? "").trim() || null,
    signed_at:                String(formData.get("signed_at") ?? "").trim() || null,
  };

  const { error } = await supabase
    .from("td1_forms")
    .upsert(payload, { onConflict: "employee_id,tax_year,form_type" });

  if (error) return { error: error.message };

  revalidatePath(`/dashboard/employees/${employeeId}/td1`);
  revalidatePath(`/dashboard/employees/${employeeId}`);
  return { success: true };
}
