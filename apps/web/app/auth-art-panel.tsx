/**
 * The brand panel on auth pages — warm coffee, coin rings and a real payslip.
 * Purely decorative, so it stays a server component.
 */
export function AuthArtPanel() {
  return (
    <div className="auth-art-panel">
      <div className="auth-art-rings" aria-hidden="true">
        <span className="ring ring-1" />
        <span className="ring ring-2" />
        <span className="ring ring-3" />
      </div>

      <div className="auth-art-content">
        <div className="auth-art-brand-row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-payroll-192.png" alt="Sky Payroll" width={42} height={42} />
          <div>
            <div className="auth-art-brand-name">Sky Payroll</div>
            <div className="auth-art-brand-tag">A Sky Health Tech product</div>
          </div>
        </div>

        <div className="auth-kicker">Canadian payroll, simplified</div>
        <p className="auth-art-quote">
          Give to Caesar.<br />
          <em>Give to Paul.</em>
        </p>
        <p className="auth-art-quote-sub">
          CRA deductions, remittances and pay stubs — handled in one calm place,
          built for Canadian businesses.
        </p>

        <div className="auth-proof">
          <span className="auth-proof-chip">✓ CRA-ready</span>
          <span className="auth-proof-chip">✓ T4 &amp; RL-1</span>
          <span className="auth-proof-chip">✓ Direct deposit</span>
        </div>

        <div className="auth-payslip" aria-hidden="true">
          <div className="auth-payslip-top">
            <span className="auth-payslip-brand">Pay stub</span>
            <span className="auth-payslip-chip">Nov 16–30</span>
          </div>
          <div className="auth-payslip-label">Net pay</div>
          <div className="auth-payslip-amount">$1,581.82</div>
          <div className="auth-payslip-lines">
            <div className="auth-payslip-line"><span>Gross pay</span><span>$2,100.00</span></div>
            <div className="auth-payslip-line"><span>CPP · EI · Tax</span><span>−$518.18</span></div>
            <div className="auth-payslip-line"><span>Employer cost</span><span>$2,265.94</span></div>
          </div>
        </div>
      </div>

      <div className="auth-art-foot">
        Sky Payroll · Sky Health Technologies Inc.<br />
        Encrypted · Canadian data residency · PIPEDA compliant
      </div>
    </div>
  );
}
