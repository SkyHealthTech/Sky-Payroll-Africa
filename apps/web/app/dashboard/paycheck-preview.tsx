"use client";

import { useActionState, useState } from "react";
import { previewPaycheck, type PreviewState } from "../../lib/actions/preview";
import { PROVINCES, PAY_FREQUENCIES } from "../../lib/provinces";

const initialState: PreviewState = {};

function money(n: number) {
  return n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

export function PaycheckPreview() {
  const [state, formAction, pending] = useActionState(previewPaycheck, initialState);
  // Controlled, rather than defaultValue — React resets uncontrolled form
  // fields to their defaults after a Server Action submits, which is why
  // this used to snap back to Ontario/biweekly/$2500 after every calculation.
  const [gross, setGross] = useState("2500");
  const [province, setProvince] = useState("ON");
  const [frequency, setFrequency] = useState("biweekly");

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h3>Preview a paycheck</h3>
          <p>2026 rates · every province</p>
        </div>
        <span className="chip chip-gold">Calculator</span>
      </div>
      <div className="panel-body preview-grid">
        <form action={formAction} className="preview-form">
          <label htmlFor="gross">Gross pay this period</label>
          <input
            id="gross"
            name="gross"
            type="number"
            step="0.01"
            min="0"
            value={gross}
            onChange={(e) => setGross(e.target.value)}
            required
          />

          <label htmlFor="province">Province</label>
          <select id="province" name="province" value={province} onChange={(e) => setProvince(e.target.value)}>
            {PROVINCES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>

          <label htmlFor="frequency">Pay frequency</label>
          <select id="frequency" name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
            {PAY_FREQUENCIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? "Calculating…" : "Calculate"}
          </button>

          {state.error && <p className="auth-error">{state.error}</p>}
        </form>

        {state.result && (
          <div className="preview-result">
            <div className="preview-line">
              <span>Gross pay</span>
              <span>{money(state.result.gross)}</span>
            </div>
            <div className="preview-line">
              <span>{state.result.isQuebec ? "QPP" : "CPP"}</span>
              <span>−{money(state.result.cppBase)}</span>
            </div>
            {state.result.cpp2 > 0.005 && (
              <div className="preview-line">
                <span>{state.result.isQuebec ? "QPP2" : "CPP2"}</span>
                <span>−{money(state.result.cpp2)}</span>
              </div>
            )}
            <div className="preview-line">
              <span>EI</span>
              <span>−{money(state.result.ei)}</span>
            </div>
            <div className="preview-line">
              <span>Federal tax</span>
              <span>−{money(state.result.fedTax)}</span>
            </div>
            <div className="preview-line">
              <span>Provincial tax</span>
              <span>−{money(state.result.provTax)}</span>
            </div>
            <div className="preview-line preview-net">
              <span>Net pay</span>
              <span>{money(state.result.net)}</span>
            </div>
          </div>
        )}
      </div>
      <p className="panel-footnote">
        This calls the same server-side <code>@skycoin/payroll-calc</code> engine that will price real pay runs —
        reading 2026 rates live from the database, not from anything hardcoded in this page.
      </p>
    </div>
  );
}
