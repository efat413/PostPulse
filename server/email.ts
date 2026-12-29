import { resolveIntegrationKey, resolveIntegrationKeyAsync } from './integrationKeys.ts';

export function isPasswordResetEmailConfigured(): boolean {
  return Boolean(resolveIntegrationKey('RESEND_API_KEY'));
}

export async function isPasswordResetEmailConfiguredAsync(): Promise<boolean> {
  return Boolean(await resolveIntegrationKeyAsync('RESEND_API_KEY'));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendMemberPasswordResetEmail(params: {
  toEmail: string;
  displayName: string;
  appName: string;
  code: string;
  resetUrl: string;
}): Promise<void> {
  const apiKey = await resolveIntegrationKeyAsync('RESEND_API_KEY');
  if (!apiKey) {
    throw new Error('Password reset email service is not configured.');
  }

  const cleanAppName = params.appName.replace(/[\r\n<>"]/g, ' ').replace(/\s+/g, ' ').trim() || 'PostPulse';
  const rawFrom = (await resolveIntegrationKeyAsync('RESEND_FROM_EMAIL')).replace(/[\r\n]/g, '').trim();
  const unquotedFrom =
    rawFrom.startsWith('"') && rawFrom.endsWith('"') && !rawFrom.includes('<')
      ? rawFrom.slice(1, -1).trim()
      : rawFrom;
  const fromEmail = unquotedFrom
    ? unquotedFrom.includes('<') && unquotedFrom.includes('>')
      ? unquotedFrom
      : `"${cleanAppName}" <${unquotedFrom}>`
    : `"${cleanAppName}" <noreply@postpulse.online>`;

  const safeAppName = escapeHtml(cleanAppName);
  const safeName = escapeHtml((params.displayName || 'Member').trim());
  const safeCode = escapeHtml(params.code);
  const safeUrl = escapeHtml(params.resetUrl);

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#ffffff;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Reset your ${safeAppName} password</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
        Hi ${safeName}, we received a request to reset the password for your ${safeAppName} member account.
      </p>
      <div style="margin:0 0 18px;padding:14px 16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin-bottom:6px;">Verification Code (Valid for 15 minutes)</div>
        <div style="font-size:26px;font-weight:700;letter-spacing:0.22em;font-family:monospace;color:#0f172a;">${safeCode}</div>
      </div>
      <p style="margin:0 0 18px;text-align:center;">
        <a href="${safeUrl}" style="display:inline-block;padding:11px 22px;background:#2563eb;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;border-radius:8px;">
          Reset Password Directly
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#64748b;">
        Or copy and paste this link in your browser:<br/>
        <span style="word-break:break-all;font-family:monospace;color:#334155;">${safeUrl}</span>
      </p>
      <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">
        If you did not request a password reset, you can safely ignore this email.
      </p>
    </div>
  `;

  const text = [
    `Reset your ${cleanAppName} password`,
    '',
    `Hi ${(params.displayName || 'Member').trim()},`,
    `Use this 6-digit verification code (expires in 15 minutes): ${params.code}`,
    '',
    `Or open this link directly to set a new password:`,
    params.resetUrl,
    '',
    'If you did not request this reset, please ignore this email.',
  ].join('\n');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [params.toEmail.trim()],
      subject: `${cleanAppName} — Password Reset Code (${params.code})`,
      html,
      text,
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Email delivery failed (${response.status}): ${errText.slice(0, 180)}`);
  }
}
