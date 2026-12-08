'use client';

/**
 * SupportChatPanel — in-app AI support assistant for Sky Payroll.
 * Opens when any component fires a 'support:open' custom event.
 * Brown (var(--gold-strong) / amber-brown) branded, streams from /api/support/chat.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

const ACCENT   = 'var(--gold-strong)';   // amber-700 (warm brown)
const ACCENT_D = 'var(--gold-strong)';   // amber-800
const APP_NAME = 'Payroll assistant';

export function SupportChatPanel() {
  const [open, setOpen]             = useState(false);
  const [messages, setMessages]     = useState<Message[]>([]);
  const [input, setInput]           = useState('');
  const [loading, setLoading]       = useState(false);
  const [escalated, setEscalated]   = useState(false);
  const [escalating, setEscalating] = useState(false);
  const bottomRef  = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLTextAreaElement>(null);
  const pathname   = usePathname();

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('support:open', handler);
    return () => window.removeEventListener('support:open', handler);
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 100); }, [open]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    const next: Message[] = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setLoading(true);
    const idx = next.length;
    setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

    try {
      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: next, page: pathname }),
      });
      if (!res.ok || !res.body) throw new Error('Failed');
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += dec.decode(value, { stream: true });
        const captured = full;
        setMessages((prev) => {
          const u = [...prev]; u[idx] = { role: 'assistant', content: captured }; return u;
        });
      }
    } catch {
      setMessages((prev) => {
        const u = [...prev]; u[idx] = { role: 'assistant', content: 'Something went wrong. Email support@skyhealthtech.ca.' }; return u;
      });
    } finally { setLoading(false); }
  }, [input, messages, loading, pathname]);

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const escalate = async () => {
    setEscalating(true);
    try {
      await fetch('/api/support/escalate', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages, page: pathname }),
      });
      setEscalated(true);
    } catch { alert('Please email support@skyhealthtech.ca directly.'); }
    finally { setEscalating(false); }
  };

  if (!open) return null;
  const canEscalate = messages.filter((m) => m.role === 'user').length >= 2;

  return (
    <>
      <div onClick={() => setOpen(false)} style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
        zIndex: 9998, backdropFilter: 'blur(2px)',
      }} />

      <div style={{
        position: 'fixed', top: 0, right: 0, bottom: 0,
        width: 'min(420px, 100vw)',
        background: '#fff',
        borderLeft: '1px solid var(--line)',
        boxShadow: '-4px 0 32px rgba(0,0,0,0.15)',
        display: 'flex', flexDirection: 'column',
        zIndex: 9999, fontFamily: 'system-ui, -apple-system, sans-serif',
      }}>

        {/* Header */}
        <div style={{
          padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.15)',
          display: 'flex', alignItems: 'center', gap: 10, background: ACCENT,
        }}>
          <div style={{
            width: 32, height: 32, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem',
          }}>💬</div>
          <div style={{ flex: 1 }}>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: '0.9rem', lineHeight: 1.2 }}>{APP_NAME}</div>
            <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.7rem' }}>Ask me anything about Sky Payroll</div>
          </div>
          <button onClick={() => setOpen(false)} style={{
            background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff',
            borderRadius: 6, padding: '4px 8px', cursor: 'pointer', fontSize: '1rem', lineHeight: 1,
          }}>✕</button>
        </div>

        {/* Messages */}
        <div style={{
          flex: 1, overflowY: 'auto', padding: '16px',
          display: 'flex', flexDirection: 'column', gap: 12,
        }}>
          {messages.length === 0 && (
            <div style={{ textAlign: 'center', color: 'var(--ink-faint)', fontSize: '0.82rem', padding: '24px 0' }}>
              <div style={{ fontSize: '2rem', marginBottom: 8 }}>👋</div>
              <strong style={{ color: 'var(--ink-soft)' }}>Hi! I'm your Payroll assistant.</strong>
              <br />Ask me about pay runs, EFT, T4s, time tracking, or employee setup.
            </div>
          )}
          {messages.map((msg, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '85%', padding: '10px 13px',
                borderRadius: msg.role === 'user' ? '16px 16px 4px 16px' : '4px 16px 16px 16px',
                background: msg.role === 'user' ? ACCENT : '#f3f4f6',
                color: msg.role === 'user' ? '#fff' : 'var(--ink)',
                fontSize: '0.82rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              }}>
                {msg.content || (loading && i === messages.length - 1 ? <span style={{ opacity: 0.5 }}>Thinking…</span> : '')}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Escalate */}
        {canEscalate && !escalated && (
          <div style={{
            padding: '8px 16px', borderTop: '1px solid var(--line)',
            background: 'var(--paper-sunken)', display: 'flex', alignItems: 'center', gap: 8,
            fontSize: '0.75rem', color: 'var(--ink-faint)',
          }}>
            <span style={{ flex: 1 }}>Still stuck? Send this conversation to our team.</span>
            <button onClick={escalate} disabled={escalating} style={{
              background: 'transparent', border: `1px solid ${ACCENT}`, color: ACCENT,
              borderRadius: 6, padding: '4px 10px', cursor: 'pointer',
              fontSize: '0.72rem', fontWeight: 600, opacity: escalating ? 0.6 : 1,
            }}>{escalating ? 'Sending…' : 'Email support'}</button>
          </div>
        )}
        {escalated && (
          <div style={{
            padding: '8px 16px', borderTop: '1px solid var(--line)',
            background: 'var(--success-bg)', fontSize: '0.75rem', color: 'var(--success)', textAlign: 'center',
          }}>✓ Transcript sent to support@skyhealthtech.ca</div>
        )}

        {/* Input */}
        <div style={{
          padding: '12px 16px', borderTop: '1px solid var(--line)',
          background: '#fff', display: 'flex', gap: 8, alignItems: 'flex-end',
        }}>
          <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey} placeholder="Ask a question… (Enter to send)"
            rows={2} disabled={loading} style={{
              flex: 1, resize: 'none', borderRadius: 10,
              border: '1px solid var(--line)', padding: '8px 12px',
              fontSize: '0.82rem', fontFamily: 'inherit', lineHeight: 1.5,
              background: 'var(--paper-sunken)', color: 'var(--ink)', outline: 'none',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = ACCENT; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--line)'; }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button onClick={send} disabled={!input.trim() || loading} style={{
              background: ACCENT, color: '#fff', border: 'none', borderRadius: 8,
              padding: '8px 14px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
              opacity: (!input.trim() || loading) ? 0.45 : 1,
            }}
              onMouseEnter={(e) => { if (input.trim() && !loading) (e.currentTarget as HTMLElement).style.background = ACCENT_D; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = ACCENT; }}
            >Send</button>
            {messages.length > 0 && (
              <button onClick={() => { setMessages([]); setEscalated(false); setInput(''); }} style={{
                background: 'transparent', color: 'var(--ink-faint)',
                border: 'none', cursor: 'pointer', fontSize: '0.7rem', padding: '2px 0',
              }}>Clear</button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
