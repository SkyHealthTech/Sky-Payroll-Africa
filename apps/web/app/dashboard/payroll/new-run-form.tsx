"use client";

import { useActionState } from "react";
import { createPayRun, type PayRunFormState } from "../../../lib/actions/payroll";

const initialState: PayRunFormState = {};

export function NewRunForm({ defaultStart, defaultEnd }: { defaultStart: string; defaultEnd: string }) {
  const [state, formAction, pending] = useActionState(createPayRun, initialState);

  return (
    <form action={formAction} className="form-grid">
      <div className="field">
        <label htmlFor="period_start">Period start</label>
        <input id="period_start" name="period_start" type="date" defaultValue={defaultStart} required />
      </div>
      <div className="field">
        <label htmlFor="period_end">Period end</label>
        <input id="period_end" name="period_end" type="date" defaultValue={defaultEnd} required />
      </div>
      <div className="field full">
        {state?.error && <p className="auth-error">{state.error}</p>}
        <button type="submit" disabled={pending} className="btn-primary" style={{ width: "auto", paddingLeft: 24, paddingRight: 24 }}>
          {pending ? "Starting…" : "Start pay run"}
        </button>
      </div>
    </form>
  );
}
