'use client';

import { useState } from 'react';

export default function DeleteAccountPage() {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('loading');
    try {
      const res = await fetch('/api/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, reason, app: 'Sky Payroll' }),
      });
      if (!res.ok) throw new Error('Request failed');
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--gold-wash)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: 'system-ui, sans-serif',
      padding: '1rem',
    }}>
      <div style={{
        background: 'white',
        borderRadius: '1rem',
        padding: '2.5rem',
        maxWidth: '480px',
        width: '100%',
        boxShadow: '0 4px 24px rgba(0,0,0,0.08)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2rem' }}>
          <div style={{
            width: 40, height: 40, borderRadius: '10px',
            background: 'var(--brand-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <span style={{ color: 'white', fontWeight: 700, fontSize: '1.1rem' }}>SP</span>
          </div>
          <div>
            <div style={{ fontWeight: 700, color: 'var(--brand-strong)', fontSize: '1rem' }}>Sky Payroll</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-faint)' }}>Sky Health Technologies</div>
          </div>
        </div>

        {status === 'done' ? (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>✓</div>
            <h2 style={{ color: 'var(--brand-strong)', marginBottom: '0.5rem' }}>Request Received</h2>
            <p style={{ color: 'var(--ink-soft)', lineHeight: 1.6 }}>
              We've received your account deletion request. Your account and all associated data will be permanently deleted within <strong>30 days</strong>. You'll receive a confirmation at <strong>{email}</strong>.
            </p>
            <p style={{ color: 'var(--ink-faint)', fontSize: '0.875rem', marginTop: '1rem' }}>
              Questions? Email <a href="mailto:support@skyhealthtech.ca" style={{ color: 'var(--brand-strong)' }}>support@skyhealthtech.ca</a>
            </p>
          </div>
        ) : (
          <>
            <h1 style={{ fontSize: '1.375rem', fontWeight: 700, color: 'var(--ink)', marginBottom: '0.5rem' }}>
              Delete Your Account
            </h1>
            <p style={{ color: 'var(--ink-soft)', marginBottom: '1.5rem', lineHeight: 1.6, fontSize: '0.9rem' }}>
              This will permanently delete your Sky Payroll account, all employee records, pay run history, and T4 data. This action cannot be undone.
            </p>
            <div style={{
              background: 'var(--critical-bg)', border: '1px solid #fecaca', borderRadius: '0.5rem',
              padding: '0.75rem 1rem', marginBottom: '1.5rem', fontSize: '0.875rem', color: 'var(--critical)',
            }}>
              ⚠️ This is permanent and irreversible.
            </div>
            <form onSubmit={handleSubmit}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--ink-soft)', marginBottom: '0.375rem', fontSize: '0.875rem' }}>
                  Account email address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  style={{
                    width: '100%', padding: '0.625rem 0.875rem', borderRadius: '0.5rem',
                    border: '1px solid var(--line)', fontSize: '0.9rem', boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontWeight: 600, color: 'var(--ink-soft)', marginBottom: '0.375rem', fontSize: '0.875rem' }}>
                  Reason for leaving (optional)
                </label>
                <textarea
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="Help us improve..."
                  rows={3}
                  style={{
                    width: '100%', padding: '0.625rem 0.875rem', borderRadius: '0.5rem',
                    border: '1px solid var(--line)', fontSize: '0.9rem', boxSizing: 'border-box',
                    resize: 'vertical', outline: 'none',
                  }}
                />
              </div>
              {status === 'error' && (
                <p style={{ color: 'var(--critical)', fontSize: '0.875rem', marginBottom: '1rem' }}>
                  Something went wrong. Please try again or email support@skyhealthtech.ca
                </p>
              )}
              <button
                type="submit"
                disabled={status === 'loading'}
                style={{
                  width: '100%', padding: '0.75rem', background: 'var(--critical)', color: 'white',
                  border: 'none', borderRadius: '0.5rem', fontWeight: 600, fontSize: '0.9rem',
                  cursor: status === 'loading' ? 'not-allowed' : 'pointer',
                  opacity: status === 'loading' ? 0.7 : 1,
                }}
              >
                {status === 'loading' ? 'Submitting…' : 'Submit Deletion Request'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
