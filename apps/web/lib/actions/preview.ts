"use server";

import { calcPeriod } from "@skycoin/payroll-calc";
import type { PayFrequency, ProvinceCode, TaxTableVersion } from "@skycoin/payroll-calc";
import { createClient } from "../supabase/server";
import { requireCurrentOrg } from "../dal";

export interface PreviewState {
  error?: string;
  result?: {
    gross: number;
    cppBase: number;
    cpp2: number;
    ei: number;
    fedTax: number;
    provTax: number;
    net: number;
    isQuebec: boolean;
  };
}

/**
 * Proves the whole Phase 0 stack end to end: a logged-in, org-scoped user
 * triggers a server action, which reads the current tax rates out of
 * Postgres (never hardcoded in this app) and runs them through
 * @skycoin/payroll-calc — the exact same package that will price real pay
 * runs once Phase 1 wires this up to real employees and real pay periods.
 */
export async function previewPaycheck(_prevState: PreviewState, formData: FormData): Promise<PreviewState> {
  await requireCurrentOrg();

  const gross = parseFloat(String(formData.get("gross") ?? ""));
  const province = String(formData.get("province") ?? "ON") as ProvinceCode;
  const frequency = String(formData.get("frequency") ?? "biweekly") as PayFrequency;

  if (!Number.isFinite(gross) || gross <= 0) {
    return { error: "Enter a gross pay amount greater than zero." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tax_table_versions")
    .select("data")
    .eq("year", "2026")
    .eq("jurisdiction_scope", "CA")
    .maybeSingle();

  if (error || !data) {
    return { error: "No 2026 tax table found in the database yet — run the seed migration (see README)." };
  }

  const taxTable = data.data as TaxTableVersion;

  const result = calcPeriod({
    periodGross: gross,
    province,
    frequency,
    ytdBefore: { gross: 0, cppBase: 0, cpp2: 0, ei: 0 },
    taxTable,
  });

  return {
    result: {
      gross: result.gross,
      cppBase: result.cppBase,
      cpp2: result.cpp2,
      ei: result.ei,
      fedTax: result.fedTax,
      provTax: result.provTax,
      net: result.net,
      isQuebec: result.isQuebec,
    },
  };
}
