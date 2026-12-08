/**
 * POST /api/support/escalate  — Sky Payroll
 *
 * Emails conversation transcript to support@skyhealthtech.ca via Resend.
 */
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const { messages, page } = await req.json() as {
    messages: { role: string; content: string }[];
    page?: string;
  };

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return NextResponse.json({ ok: false, error: 'Email not configured' }, { status: 503 });
  }

  const transcript = messages
    .map((m) => `**${m.role === 'user' ? 'User' : 'Assistant'}:** ${m.content}`)
    .join('\n\n');

  const html = `
<h2>Sky Payroll — Support Escalation</h2>
<p><strong>Page:</strong> ${page ?? 'unknown'}</p>
<p><strong>Time:</strong> ${new Date().toISOString()}</p>
<hr/>
<pre style="font-family:monospace;white-space:pre-wrap">${transcript.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</pre>
<hr/>
<p style="color:#888;font-size:12px">Submitted via in-app Payroll assistant.</p>
`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Payroll assistant <noreply@skyhealthtech.ca>',
      to: ['support@skyhealthtech.ca'],
      subject: `[Support Escalation] Payroll assistant — ${new Date().toLocaleDateString()}`,
      html,
    }),
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
