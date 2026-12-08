"use client";

import { useActionState } from "react";
import { calculateLines, type PayRunFormState } from "../../../../lib/actions/payroll";

const initialState: PayRunFormState = {};

interface EmployeeRow {
  id: string;
  first_name: string;
  last_name: string;
  pay_type: "hourly" | "salary";
  hourly_rate: number;
  hours_per_period: number;
  annual_salary: number;
}

export function HoursForm({
  payRunId,
  employees,
  recalculating,
  timeclockHours = {},
}: {
  payRunId: string;
  employees: EmployeeRow[];
  recalculating: boolean;
  timeclockHours?: Record<string, number>;
}) {
  const calculateForThisRun = calculateLines.bind(null, payRunId);
  const [state, formAction, pending] = useActionState(calculateForThisRun, initialState);

  return (
    <form action={formAction}>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Pay type</th>
              <th className="num">Rate</th>
              <th className="num">Regular hours</th>
              <th className="num">OT hours <span style={{ fontWeight: 400, color: "var(--ink-faint)", fontSize: "0.75em" }}>(1.5×)</span></th>
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td className="row-name">
                  {emp.first_name} {emp.last_name}
                </td>
                <td>{emp.pay_type === "salary" ? "Salary" : "Hourly"}</td>
                <td className="num">
                  {emp.pay_type === "salary"
                    ? `$${Number(emp.annual_salary).toLocaleString()}/yr`
                    : `$${Number(emp.hourly_rate).toFixed(2)}/hr`}
                </td>
                <td className="num">
                  {emp.pay_type === "hourly" ? (
                    <div style={{ display: "inline-block", textAlign: "right" }}>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        name={`hours_${emp.id}`}
                        defaultValue={timeclockHours[emp.id] ?? emp.hours_per_period}
                        style={{ width: 90, textAlign: "right" }}
                      />
                      {timeclockHours[emp.id] !== undefined ? (
                        <div style={{ fontSize: "0.68rem", color: "#059669", marginTop: 2, fontWeight: 600 }}>
                          ⏱ from time clock
                        </div>
                      ) : (
                        <div style={{ fontSize: "0.68rem", color: "var(--ink-faint)", marginTop: 2 }}>
                          default
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="row-sub">salaried</span>
                  )}
                </td>
                <td className="num">
                  {emp.pay_type === "hourly" ? (
                    <div style={{ display: "inline-block", textAlign: "right" }}>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        name={`ot_hours_${emp.id}`}
                        defaultValue={0}
                        placeholder="0"
                        style={{ width: 90, textAlign: "right" }}
                      />
                      <div style={{ fontSize: "0.68rem", color: "var(--ink-faint)", marginTop: 2 }}>
                        at 1.5× rate
                      </div>
                    </div>
                  ) : (
                    <span className="row-sub">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {state?.error && <p className="auth-error">{state.error}</p>}

      <button type="submit" disabled={pending} className="btn-primary" style={{ width: "auto", marginTop: 16, paddingLeft: 24, paddingRight: 24 }}>
        {pending ? "Calculating…" : recalculating ? "Recalculate" : "Calculate pay run"}
      </button>
    </form>
  );
}
