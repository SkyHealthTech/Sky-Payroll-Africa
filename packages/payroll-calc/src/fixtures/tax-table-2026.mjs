// 2026 Canadian payroll tax reference data.
//
// This is a FIXTURE: it's the authoritative source used to (a) generate the
// `tax_table_versions` seed row for Supabase (see scripts/generate-tax-table-seed.mjs)
// and (b) drive the payroll-calc unit tests. The deployed app never imports
// this file at runtime — it reads the equivalent row out of the database, so
// a future tax year is a reviewed data migration, not a code change.
//
// Gathered from published 2026 rate tables (CRA federal brackets, provincial
// budgets, Retraite Québec QPP figures). Treat this as a strong estimate:
// cross-check against CRA's official T4127/PDOC figures before relying on it
// for real remittances, and get a second pair of eyes on any number here
// before the 2027 update replaces it.

export const TAX_TABLE_2026 = {
  year: "2026",

  federalBrackets: [
    { upTo: 58523, rate: 0.14 },
    { upTo: 117045, rate: 0.205 },
    { upTo: 181440, rate: 0.26 },
    { upTo: 258482, rate: 0.29 },
    { upTo: Infinity, rate: 0.33 },
  ],
  federalBpa: 16452,
  quebecFederalAbatementRate: 0.165,

  provinces: {
    ON: {
      name: "Ontario",
      bpa: 12989,
      brackets: [
        { upTo: 53891, rate: 0.0505 },
        { upTo: 107785, rate: 0.0915 },
        { upTo: 150000, rate: 0.1116 },
        { upTo: 220000, rate: 0.1216 },
        { upTo: Infinity, rate: 0.1316 },
      ],
      surtax: { t1: 5818, r1: 0.2, t2: 7446, r2: 0.16 },
    },
    BC: {
      name: "British Columbia",
      bpa: 13216,
      brackets: [
        { upTo: 50363, rate: 0.056 },
        { upTo: 100728, rate: 0.077 },
        { upTo: 115648, rate: 0.105 },
        { upTo: 140430, rate: 0.1229 },
        { upTo: 190405, rate: 0.147 },
        { upTo: 265545, rate: 0.168 },
        { upTo: Infinity, rate: 0.205 },
      ],
    },
    AB: {
      name: "Alberta",
      bpa: 22769,
      brackets: [
        { upTo: 61200, rate: 0.08 },
        { upTo: 154259, rate: 0.10 },
        { upTo: 185111, rate: 0.12 },
        { upTo: 246813, rate: 0.13 },
        { upTo: 370220, rate: 0.14 },
        { upTo: Infinity, rate: 0.15 },
      ],
    },
    SK: {
      name: "Saskatchewan",
      bpa: 20381,
      brackets: [
        { upTo: 54532, rate: 0.105 },
        { upTo: 155805, rate: 0.125 },
        { upTo: Infinity, rate: 0.145 },
      ],
    },
    MB: {
      name: "Manitoba",
      bpa: 15780,
      brackets: [
        { upTo: 47000, rate: 0.108 },
        { upTo: 100000, rate: 0.1275 },
        { upTo: Infinity, rate: 0.174 },
      ],
    },
    QC: {
      name: "Quebec",
      bpa: 18952,
      brackets: [
        { upTo: 54345, rate: 0.14 },
        { upTo: 108680, rate: 0.19 },
        { upTo: 132245, rate: 0.24 },
        { upTo: Infinity, rate: 0.2575 },
      ],
    },
    NB: {
      name: "New Brunswick",
      bpa: 13664,
      brackets: [
        { upTo: 52333, rate: 0.094 },
        { upTo: 104666, rate: 0.14 },
        { upTo: 193861, rate: 0.16 },
        { upTo: Infinity, rate: 0.195 },
      ],
    },
    NS: {
      name: "Nova Scotia",
      bpa: 11932,
      brackets: [
        { upTo: 30995, rate: 0.0879 },
        { upTo: 61991, rate: 0.1495 },
        { upTo: 97417, rate: 0.1667 },
        { upTo: 157124, rate: 0.175 },
        { upTo: Infinity, rate: 0.21 },
      ],
    },
    PE: {
      name: "Prince Edward Island",
      bpa: 15000,
      brackets: [
        { upTo: 33928, rate: 0.095 },
        { upTo: 65820, rate: 0.1347 },
        { upTo: 106890, rate: 0.166 },
        { upTo: 142520, rate: 0.1762 },
        { upTo: 200000, rate: 0.19 },
        { upTo: Infinity, rate: 0.20 },
      ],
    },
    NL: {
      name: "Newfoundland and Labrador",
      bpa: 13094,
      brackets: [
        { upTo: 44678, rate: 0.087 },
        { upTo: 89354, rate: 0.145 },
        { upTo: 159528, rate: 0.158 },
        { upTo: 223340, rate: 0.178 },
        { upTo: 285319, rate: 0.198 },
        { upTo: 570638, rate: 0.208 },
        { upTo: 1141275, rate: 0.213 },
        { upTo: Infinity, rate: 0.218 },
      ],
    },
    YT: {
      name: "Yukon",
      bpa: 16452,
      brackets: [
        { upTo: 58523, rate: 0.064 },
        { upTo: 117045, rate: 0.09 },
        { upTo: 181440, rate: 0.109 },
        { upTo: 500000, rate: 0.128 },
        { upTo: Infinity, rate: 0.15 },
      ],
    },
    NT: {
      name: "Northwest Territories",
      bpa: 18198,
      brackets: [
        { upTo: 53003, rate: 0.059 },
        { upTo: 106009, rate: 0.086 },
        { upTo: 172346, rate: 0.122 },
        { upTo: Infinity, rate: 0.1405 },
      ],
    },
    NU: {
      name: "Nunavut",
      bpa: 19659,
      brackets: [
        { upTo: 55801, rate: 0.04 },
        { upTo: 111602, rate: 0.07 },
        { upTo: 181439, rate: 0.09 },
        { upTo: Infinity, rate: 0.115 },
      ],
    },
  },

  cpp: {
    ympe: 74600,
    yampe: 85000,
    exempt: 3500,
    baseRateCpp: 0.0595,
    baseRateQpp: 0.063,
    tier2Rate: 0.04,
    maxBaseCpp: 4230.45,
    maxBaseQpp: 4479.30,
    maxTier2: 416,
  },

  ei: {
    mie: 68900,
    empRate: 0.0163,
    empRateQc: 0.0130,
    erRate: 0.0228,
    erRateQc: 0.0182,
  },
};
