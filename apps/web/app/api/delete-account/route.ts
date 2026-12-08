import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';

// Lazy init — avoids module-level throw during `next build` when RESEND_API_KEY is absent
function getResend() { return new Resend(process.env.RESEND_API_KEY); }

export async function POST(req: NextRequest) {
  try {
    const { email, reason, app } = await req.json();
    if (!email) return NextResponse.json({ error: 'Email is required' }, { status: 400 });

    await getResend().emails.send({
      from: 'Sky Health Technologies <noreply@skyhealthtech.ca>',
      to: 'support@skyhealthtech.ca',
      subject: `Account Deletion Request — ${app}`,
      html: `
        <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:2rem;">
          <h2 style="color:#0e7490;">Account Deletion Request</h2>
          <p><strong>App:</strong> ${app}</p>
          <p><strong>User email:</strong> ${email}</p>
          <p><strong>Reason:</strong> ${reason || 'Not provided'}</p>
          <p><strong>Requested at:</strong> ${new Date().toUTCString()}</p>
          <hr style="margin:1.5rem 0;border:none;border-top:1px solid #e5e7eb;"/>
          <p style="color:#6b7280;font-size:0.875rem;">
            Action required: Delete the Supabase auth user and all associated data for <strong>${email}</strong> within 30 days.
          </p>
        </div>
      `,
    });

    await getResend().emails.send({
      from: 'Sky Health Technologies <noreply@skyhealthtech.ca>',
      to: email,
      subject: `Your ${app} account deletion request`,
      html: `
        <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:2rem;">
          <h2 style="color:#0e7490;">Deletion Request Received</h2>
          <p>Hi,</p>
          <p>We've received your request to delete your <strong>${app}</strong> account and all associated data.</p>
          <p>Your account will be permanently deleted within <strong>30 days</strong>.</p>
          <p>If you did not make this request, please contact us immediately at <a href="mailto:support@skyhealthtech.ca">support@skyhealthtech.ca</a>.</p>
          <p style="color:#6b7280;font-size:0.875rem;margin-top:2rem;">Sky Health Technologies · support@skyhealthtech.ca</p>
        </div>
      `,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('delete-account error', err);
    return NextResponse.json({ error: 'Failed to send request' }, { status: 500 });
  }
}
