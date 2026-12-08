// Display copy for the CRA remitter types an organization can be on. See
// supabase/migrations/0006_remitter_type.sql for what actually drives the
// remittance math, and lib/actions/remittances.ts for the period/due-date
// rules per type.
export const REMITTER_TYPES: { value: "regular" | "threshold_1" | "threshold_2"; label: string; helper: string }[] = [
  {
    value: "regular",
    label: "Regular",
    helper: "Most small employers. One remittance a month, due the 15th of the following month.",
  },
  {
    value: "threshold_1",
    label: "Accelerated -- threshold 1",
    helper: "Average monthly withholding of $25,000-$99,999.99. Two remittances a month: by the 25th, and by the 10th of the next month.",
  },
  {
    value: "threshold_2",
    label: "Accelerated -- threshold 2",
    helper: "Average monthly withholding of $100,000+. Up to four remittances a month, each due within 3 working days of its period ending.",
  },
];
