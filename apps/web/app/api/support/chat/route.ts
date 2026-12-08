/**
 * POST /api/support/chat  — Sky Payroll
 *
 * Streaming support chat powered by Claude Haiku.
 * Accepts: { messages: [{role, content}], page?: string }
 * Returns: text/plain stream of assistant response chunks.
 */
import { NextRequest } from 'next/server';

export const runtime = 'nodejs';

const SYSTEM = `You are the Payroll assistant — a knowledgeable, friendly AI built into Sky Payroll by Sky Health Technologies. Your job is to help Canadian employers and HR administrators run payroll, manage employees, and stay compliant with CRA regulations.

**What you know about Sky Payroll:**
- Dashboard: pay run summaries, upcoming payroll reminders, EFT status, referral program
- Employees: add/edit employees, TD1 federal/provincial forms, bank account (EFT) details, linking employee accounts, Record of Employment (ROE)
- Payroll Runs: create pay runs, review gross/net pay, statutory deductions (CPP, EI, income tax), mark as paid, download CPA-005 EFT files, T4 slips, pay stubs
- Time & Attendance: clock in/out, geolocation-based verification, admin time log review, 7-hour timestamp offset awareness, approve/reject time entries
- Remittances: CRA payroll remittance summaries (PD7A), monthly/quarterly filing deadlines
- Reports: payroll summary reports, employee earnings, CSV export
- Settings: organization profile, EFT originator configuration (Sky Wire), Stripe billing, notification preferences
- Employee Portal: self-serve portal for employees to view pay stubs, submit TD1, clock in/out
- Sky Wire integration: 1-click payroll disbursement via EFT through the Sky Wire payment rail
- Stripe billing: subscription plans (Starter, Growth, Pro), billing portal

**Common troubleshooting:**
- "Invite email not received" — check spam; resend from Employees page; verify email address
- "Can't clock in" — ensure geolocation is enabled in browser settings; check geofence radius in Settings
- "EFT file download not working" — EFT requires bank account set up for each employee; check Settings > EFT Originator
- "T4 not generating" — T4s generate after year-end; ensure all pay runs for the year are finalized
- "CPP/EI deductions seem wrong" — rates update annually; Sky Payroll uses the current CRA rates for the payroll year
- "Time log showing 7 hours off" — known UTC offset issue; admin view shows corrected times

**Tone:** Warm, clear, and practical. Users are small-business owners and office managers who may not be payroll experts.`;

export async function POST(req: NextRequest) {
  const { messages, page } = await req.json() as {
    messages: { role: 'user' | 'assistant'; content: string }[];
    page?: string;
  };

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return new Response('ANTHROPIC_API_KEY not configured', { status: 503 });
  }

  const systemWithContext = page
    ? `${SYSTEM}\n\nThe user is currently on: ${page}`
    : SYSTEM;

  const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      stream: true,
      system: systemWithContext,
      messages,
    }),
  });

  if (!anthropicRes.ok || !anthropicRes.body) {
    const err = await anthropicRes.text();
    return new Response(`AI error: ${err}`, { status: 502 });
  }

  const body = anthropicRes.body;
  const outStream = new ReadableStream({
    async start(controller) {
      const reader = body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const data = line.slice(6).trim();
            if (!data || data === '[DONE]') continue;
            try {
              const evt = JSON.parse(data);
              if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta') {
                controller.enqueue(new TextEncoder().encode(evt.delta.text));
              }
            } catch { /* skip malformed */ }
          }
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(outStream, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
