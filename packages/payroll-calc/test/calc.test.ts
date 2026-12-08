import { describe, expect, it } from "vitest";
import { bracketTax, bandOverlap, calcPeriod, employeePeriodGross } from "../src/calc.js";
import { TAX_TABLE_2026 } from "../src/fixtures/tax-table-2026.mjs";
import type { TaxTableVersion, YtdBeforePeriod } from "../src/types.js";

// The fixture uses Infinity for "no upper bound" (fine in JS/TS); the DB
// seed swaps that for a large finite sentinel. Both must produce identical
// results, since Math.min() treats them the same way for any real income.
const taxTable = TAX_TABLE_2026 as unknown as TaxTableVersion;

const zeroYtd: YtdBeforePeriod = { gross: 0, cppBase: 0, cpp2: 0, ei: 0 };

describe("bracketTax", () => {
  it("applies only the first bracket's rate below its threshold", () => {
    expect(bracketTax(50000, taxTable.federalBrackets)).toBeCloseTo(50000 * 0.14, 5);
  });

  it("applies marginal rates progressively across brackets", () => {
    // $70,000 = all of bracket 1 ($58,523 @ 14%) + remainder ($11,477 @ 20.5%)
    const expected = 58523 * 0.14 + (70000 - 58523) * 0.205;
    expect(bracketTax(70000, taxTable.federalBrackets)).toBeCloseTo(expected, 5);
  });
});

describe("bandOverlap", () => {
  it("returns 0 when the period is entirely below the band", () => {
    expect(bandOverlap(1000, 0, 3500, 74600)).toBe(0);
  });

  it("returns the full period amount when entirely inside the band", () => {
    expect(bandOverlap(1000, 10000, 3500, 74600)).toBe(1000);
  });

  it("returns only the portion that crosses into the band", () => {
    // YTD is 74000 before this period, band opens at 74600 (YMPE). The first
    // 600 of this 2000 period gross tops up to the YMPE; the remaining 1400
    // falls inside the [74600, 85000] band.
    expect(bandOverlap(2000, 74000, 74600, 85000)).toBe(1400);
  });
});

describe("calcPeriod — regression cases (validated against the v1 prototype)", () => {
  it("$3,000 biweekly, Ontario, first period of the year", () => {
    const r = calcPeriod({
      periodGross: 3000,
      province: "ON",
      frequency: "biweekly",
      ytdBefore: zeroYtd,
      taxTable,
    });
    expect(r.net).toBeCloseTo(2236.22, 1);
    expect(r.isQuebec).toBe(false);
  });

  it("$3,000 biweekly, Quebec, first period of the year — uses QPP + federal abatement", () => {
    const r = calcPeriod({
      periodGross: 3000,
      province: "QC",
      frequency: "biweekly",
      ytdBefore: zeroYtd,
      taxTable,
    });
    expect(r.net).toBeCloseTo(2099.65, 1);
    expect(r.isQuebec).toBe(true);
    // QPP base rate (6.3%) is higher than CPP (5.95%), so QC's CPP-equivalent
    // deduction should exceed what an identical ON earner pays.
    const onEquivalent = calcPeriod({
      periodGross: 3000, province: "ON", frequency: "biweekly", ytdBefore: zeroYtd, taxTable,
    });
    expect(r.cppBase).toBeGreaterThan(onEquivalent.cppBase);
  });

  it("does not deduct CPP on a period below the prorated basic exemption", () => {
    // Biweekly exemption = 3500 / 26 = 134.62. A $100 period should owe $0 base CPP.
    const r = calcPeriod({
      periodGross: 100, province: "ON", frequency: "biweekly", ytdBefore: zeroYtd, taxTable,
    });
    expect(r.cppBase).toBe(0);
  });

  it("stops deducting base CPP once the employee has already hit the annual max", () => {
    const r = calcPeriod({
      periodGross: 5000,
      province: "ON",
      frequency: "biweekly",
      ytdBefore: { gross: 90000, cppBase: taxTable.cpp.maxBaseCpp, cpp2: 0, ei: 0 },
      taxTable,
    });
    expect(r.cppBase).toBe(0);
  });

  it("opens the CPP2 band once cumulative gross crosses the YMPE", () => {
    // YTD gross already at 74,000 (just under the 74,600 YMPE); a 2,000
    // period tops up the first 600 to reach the YMPE, then pushes the
    // remaining 1,400 into the CPP2 band.
    const r = calcPeriod({
      periodGross: 2000,
      province: "ON",
      frequency: "biweekly",
      ytdBefore: { gross: 74000, cppBase: taxTable.cpp.maxBaseCpp, cpp2: 0, ei: 0 },
      taxTable,
    });
    expect(r.cpp2).toBeCloseTo(1400 * taxTable.cpp.tier2Rate, 5);
  });

  it("caps EI at the maximum insurable earnings", () => {
    const r = calcPeriod({
      periodGross: 5000,
      province: "AB",
      frequency: "biweekly",
      ytdBefore: { gross: 69000, cppBase: 0, cpp2: 0, ei: taxTable.ei.mie * taxTable.ei.empRate },
      taxTable,
    });
    expect(r.ei).toBe(0);
  });

  it("applies the Ontario surtax only above its thresholds", () => {
    const modestIncome = calcPeriod({
      periodGross: 1500, province: "ON", frequency: "biweekly", ytdBefore: zeroYtd, taxTable,
    });
    const highIncome = calcPeriod({
      periodGross: 8000, province: "ON", frequency: "biweekly", ytdBefore: zeroYtd, taxTable,
    });
    // Sanity check: surtax pushes the effective provincial rate up, so the
    // high earner's provincial tax should be more than proportionally larger.
    const modestRate = modestIncome.provTax / modestIncome.gross;
    const highRate = highIncome.provTax / highIncome.gross;
    expect(highRate).toBeGreaterThan(modestRate);
  });

  it("net + total deductions always reconstructs gross", () => {
    const r = calcPeriod({
      periodGross: 2417.5, province: "BC", frequency: "semimonthly", ytdBefore: zeroYtd, taxTable,
    });
    expect(r.net + r.totalDeductions).toBeCloseTo(r.gross, 6);
  });
});

describe("employeePeriodGross", () => {
  it("computes salary pay from annual salary and frequency", () => {
    const r = employeePeriodGross({ payType: "salary", annualSalary: 68000, frequency: "biweekly" });
    expect(r.gross).toBeCloseTo(2615.3846, 3);
    expect(r.overtimeGross).toBe(0);
  });

  it("computes hourly pay from rate and hours", () => {
    const r = employeePeriodGross({ payType: "hourly", hourlyRate: 28, hours: 75, frequency: "biweekly" });
    expect(r.gross).toBe(2100);
    expect(r.regularGross).toBe(2100);
    expect(r.overtimeGross).toBe(0);
  });

  it("computes overtime pay at 1.5x rate", () => {
    const r = employeePeriodGross({ payType: "hourly", hourlyRate: 20, hours: 80, overtimeHours: 8, frequency: "biweekly" });
    expect(r.regularGross).toBe(1600);
    expect(r.overtimeGross).toBeCloseTo(240, 5);
    expect(r.gross).toBeCloseTo(1840, 5);
  });
});
