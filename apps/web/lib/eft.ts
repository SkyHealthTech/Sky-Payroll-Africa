/**
 * CPA Standard 005 EFT file builder — Credit transactions (payroll direct deposit).
 *
 * Shared between:
 *   - /dashboard/payroll/[id]/eft  (admin download)
 *   - billing webhook (auto-generation after ACSS employer debit confirms)
 *
 * File structure (each record = 240 chars + CRLF):
 *   A record  — originator header
 *   C records — one credit per employee
 *   Z record  — trailer with totals
 */

// ── Formatting helpers ─────────────────────────────────────────────────────────

/** Pad / truncate a string to exactly `len` chars, right-padded with spaces. */
function str(s: string | null | undefined, len: number): string {
  return String(s ?? "").slice(0, len).padEnd(len, " ");
}

/** Zero-pad a number to exactly `len` chars (left-pad). */
function num(n: number, len: number): string {
  return String(Math.round(n)).slice(0, len).padStart(len, "0");
}

/** Build a 9-char routing number: '0' + institution(3) + transit(5). */
function routing(institution: string, transit: string): string {
  return "0" + institution.padStart(3, "0") + transit.padStart(5, "0");
}

/** YYMMDD */
function yymmdd(d: Date): string {
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${dd}`;
}

/** HHMM */
function hhmm(d: Date): string {
  return String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0");
}

// ── Public types ───────────────────────────────────────────────────────────────

export interface EftOrgInfo {
  /** 3-digit CPA institution code */
  institution: string;
  /** 5-digit transit number */
  transit: string;
  /** Account number (up to 12 chars) */
  account: string;
  /** Short name (≤15 chars) — appears on employee bank statement */
  shortName: string;
  /** Full legal org name */
  longName: string;
}

export interface EftEmployeePayment {
  /** 3-digit CPA institution code */
  institution: string;
  /** 5-digit transit number */
  transit: string;
  /** Employee account number */
  account: string;
  /** Amount in cents */
  amountCents: number;
  /** Employee full name */
  employeeName: string;
  /** Unique reference per payment (≤19 chars) — e.g. "PAY202610001" */
  referenceNumber: string;
}

// ── Record builders ────────────────────────────────────────────────────────────

function buildARecord(
  logicalCount: number,
  org: EftOrgInfo,
  creationDate: Date,
): string {
  const r = routing(org.institution, org.transit);
  const record = [
    "A",
    "0",
    num(logicalCount, 7),
    r,
    yymmdd(creationDate),
    hhmm(creationDate),
    "1",
    "00000",
    str("", 20),
    "CAD",
    str("", 183),
  ].join("");

  if (record.length !== 240) throw new Error(`A record is ${record.length} chars, expected 240`);
  return record;
}

function buildCRecord(
  payment: EftEmployeePayment,
  org: EftOrgInfo,
  paymentDate: Date,
): string {
  const payeeRouting = routing(payment.institution, payment.transit);
  const origRouting  = routing(org.institution, org.transit);

  const record = [
    "C",
    "0",
    payeeRouting,
    str(payment.account, 12),
    num(payment.amountCents, 10),
    yymmdd(paymentDate),
    "200",                                             // transaction type: payroll direct deposit
    origRouting,
    str(org.account, 12),
    str(payment.referenceNumber, 19),
    str(payment.employeeName.toUpperCase(), 30),
    str(org.shortName.toUpperCase(), 15),
    str(payment.referenceNumber, 15),
    payeeRouting,
    str(payment.account, 12),
    str("PAYROLL", 22),
    str(org.longName.toUpperCase(), 30),
    str("", 25),
  ].join("");

  if (record.length !== 240) throw new Error(`C record is ${record.length} chars, expected 240`);
  return record;
}

function buildZRecord(
  logicalCount: number,
  org: EftOrgInfo,
  creationDate: Date,
  totalCreditCents: number,
  creditCount: number,
): string {
  const r = routing(org.institution, org.transit);
  const record = [
    "Z",
    "0",
    num(logicalCount, 7),
    r,
    yymmdd(creationDate),
    num(totalCreditCents, 14),
    num(creditCount, 8),
    num(0, 14),
    num(0, 8),
    str("", 172),
  ].join("");

  if (record.length !== 240) throw new Error(`Z record is ${record.length} chars, expected 240`);
  return record;
}

// ── Public builder ─────────────────────────────────────────────────────────────

/**
 * Build a complete CPA 005 EFT file string ready to write to disk or attach to an email.
 * Records are joined with CRLF as required by the spec.
 */
export function buildCPAEftFile(
  org: EftOrgInfo,
  payments: EftEmployeePayment[],
  paymentDate: Date,
  creationDate: Date = new Date(),
): string {
  const creditCount   = payments.length;
  const logicalCount  = 1 + creditCount + 1; // A + C records + Z
  const totalCreditCents = payments.reduce((s, p) => s + p.amountCents, 0);

  const aRecord  = buildARecord(logicalCount, org, creationDate);
  const cRecords = payments.map((p) => buildCRecord(p, org, paymentDate));
  const zRecord  = buildZRecord(logicalCount, org, creationDate, totalCreditCents, creditCount);

  return [aRecord, ...cRecords, zRecord].join("\r\n") + "\r\n";
}

/**
 * Build a filename for the EFT file.
 * e.g. "payroll_eft_20261031.txt"
 */
export function eftFilename(periodEnd: string): string {
  return `payroll_eft_${periodEnd.replace(/-/g, "")}.txt`;
}
