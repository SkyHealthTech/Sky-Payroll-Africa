/**
 * Shapes for the data this engine consumes. None of these values are
 * hardcoded in the engine itself — they come from the `tax_table_versions`
 * table in Postgres (see supabase/seed/2026_tax_tables.ts), so a new tax
 * year is a reviewed data change, not a code deploy.
 */

export type ProvinceCode =
  | "ON" | "BC" | "AB" | "SK" | "MB" | "QC" | "NB" | "NS" | "PE" | "NL"
  | "YT" | "NT" | "NU";

export type PayFrequency = "weekly" | "biweekly" | "semimonthly" | "monthly";

export interface TaxBracket {
  /** Upper bound of this bracket, in dollars of annual taxable income. Use Infinity for the top bracket. */
  upTo: number;
  /** Marginal rate applied to income within this bracket. */
  rate: number;
}

export interface OntarioSurtax {
  /** Surtax threshold 1: basic Ontario tax above this amount attracts rate1. */
  t1: number;
  r1: number;
  /** Surtax threshold 2: basic Ontario tax above this amount attracts an *additional* rate2, on top of rate1. */
  t2: number;
  r2: number;
}

export interface ProvinceTaxTable {
  name: string;
  bpa: number;
  brackets: TaxBracket[];
  /** Only Ontario has this, as of 2026. */
  surtax?: OntarioSurtax;
}

export interface CppParameters {
  /** Year's Maximum Pensionable Earnings. */
  ympe: number;
  /** Year's Additional Maximum Pensionable Earnings (the CPP2/QPP2 ceiling). */
  yampe: number;
  /** Annual basic exemption, prorated per pay period. */
  exempt: number;
  /** Base CPP rate (employee = employer). */
  baseRateCpp: number;
  /** Base QPP rate for Quebec (employee = employer) — historically higher than CPP. */
  baseRateQpp: number;
  /** CPP2/QPP2 rate on earnings between YMPE and YAMPE (employee = employer). */
  tier2Rate: number;
  maxBaseCpp: number;
  maxBaseQpp: number;
  maxTier2: number;
}

export interface EiParameters {
  /** Maximum Insurable Earnings. */
  mie: number;
  empRate: number;
  empRateQc: number;
  erRate: number;
  erRateQc: number;
}

export interface TaxTableVersion {
  /** e.g. "2026". Matches the `year` column of tax_table_versions. */
  year: string;
  federalBrackets: TaxBracket[];
  federalBpa: number;
  /** Quebec's reduction of federal tax payable, to account for the province collecting its own tax. */
  quebecFederalAbatementRate: number;
  provinces: Record<ProvinceCode, ProvinceTaxTable>;
  cpp: CppParameters;
  ei: EiParameters;
}

export const PERIODS_PER_YEAR: Record<PayFrequency, number> = {
  weekly: 52,
  biweekly: 26,
  semimonthly: 24,
  monthly: 12,
};

/** Cumulative-to-date figures for one employee, as of the start of the period being calculated. */
export interface YtdBeforePeriod {
  /** Total gross pay year-to-date, before this period. Drives the CPP2/QPP2 and EI band calculations. */
  gross: number;
  /** Total base CPP/QPP contributed year-to-date, before this period. Caps the base contribution. */
  cppBase: number;
  /** Total CPP2/QPP2 contributed year-to-date, before this period. */
  cpp2: number;
  /** Total EI premiums paid year-to-date, before this period. */
  ei: number;
}

export interface PeriodCalcResult {
  gross: number;
  cppBase: number;
  cpp2: number;
  ei: number;
  fedTax: number;
  provTax: number;
  totalDeductions: number;
  net: number;
  employerCpp: number;
  employerCpp2: number;
  employerEi: number;
  /** True if Quebec-specific rules (QPP, federal abatement) were applied. */
  isQuebec: boolean;
}
