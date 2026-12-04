import { getSupabase } from './supabase';

const MS_TOKEN_STORAGE_KEY = 'apex_ms_provider_token';

function escapeHtml(value?: string | null): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeEmailList(emails?: string | string[] | null): string[] {
  if (!emails) return [];
  const raw = Array.isArray(emails) ? emails : emails.split(/[;,]/);
  return Array.from(
    new Set(
      raw
        .map((e) => e.trim())
        .filter((e) => e.includes('@'))
    )
  );
}

export function resolveUserEmail(email?: string | null, domain = '@apexscengineering.com'): string {
  const trimmed = (email || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const normalizedDomain = domain.startsWith('@') ? domain : `@${domain}`;
  return `${trimmed}${normalizedDomain}`;
}

export interface GraphMailResult {
  sent: boolean;
  reason?: 'no_token' | 'no_recipient' | 'disabled' | 'expired' | 'error';
  error?: string;
}

async function getMicrosoftAccessToken(): Promise<string | null> {
  try {
    const { data } = await getSupabase().auth.getSession();
    const sessionToken = (data?.session as any)?.provider_token as string | undefined;
    if (sessionToken) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(MS_TOKEN_STORAGE_KEY, sessionToken);
      }
      return sessionToken;
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    return localStorage.getItem(MS_TOKEN_STORAGE_KEY);
  }
  return null;
}

export function clearCachedMicrosoftToken(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(MS_TOKEN_STORAGE_KEY);
  }
}

export async function sendGraphMail(params: {
  to: string | string[];
  cc?: string | string[];
  subject: string;
  htmlBody: string;
}): Promise<GraphMailResult> {
  const toList = normalizeEmailList(params.to);
  if (toList.length === 0) return { sent: false, reason: 'no_recipient' };

  const token = await getMicrosoftAccessToken();
  if (!token) return { sent: false, reason: 'no_token' };

  const ccList = normalizeEmailList(params.cc).filter((e) => !toList.includes(e));

  try {
    const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          subject: params.subject,
          body: {
            contentType: 'HTML',
            content: params.htmlBody,
          },
          toRecipients: toList.map((address) => ({ emailAddress: { address } })),
          ...(ccList.length > 0
            ? { ccRecipients: ccList.map((address) => ({ emailAddress: { address } })) }
            : {}),
        },
        saveToSentItems: true,
      }),
    });

    if (res.status === 401 || res.status === 403) {
      clearCachedMicrosoftToken();
      const errText = await res.text().catch(() => '');
      console.warn('Microsoft Graph sendMail auth error:', res.status, errText);
      return { sent: false, reason: 'expired', error: errText || `HTTP ${res.status}` };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('Microsoft Graph sendMail failed:', res.status, errText);
      return { sent: false, reason: 'error', error: errText || `HTTP ${res.status}` };
    }

    return { sent: true };
  } catch (err: any) {
    console.warn('Microsoft Graph sendMail exception:', err);
    return { sent: false, reason: 'error', error: err?.message || String(err) };
  }
}

export const mailService = {
  async sendTimesheet(params: {
    mailEnabled: boolean;
    toEmail: string;
    ownerName: string;
    week: number;
    year: number;
    monday: Date;
    rows: Array<{
      projectLabel: string;
      typeName: string;
      days: Array<string | number>;
    }>;
  }): Promise<GraphMailResult> {
    if (!params.mailEnabled) return { sent: false, reason: 'disabled' };
    if (!params.toEmail) return { sent: false, reason: 'no_recipient' };

    const fmtDate = (d: Date) =>
      `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    const fmtDDMM = (d: Date) =>
      `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

    const sunday = new Date(params.monday.getTime() + 6 * 86400000);
    const englishDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const head = englishDays
      .map((name, i) => {
        const d = new Date(params.monday.getTime() + i * 86400000);
        return `<th>${name} ${fmtDDMM(d)}</th>`;
      })
      .join('');

    const rowsHtml = params.rows
      .map((row) => {
        const total = row.days.reduce<number>((sum, c) => sum + (parseFloat(String(c)) || 0), 0);
        const cellsHtml = row.days
          .map((c) => `<td style='text-align:right'>${escapeHtml(String(c ?? ''))}</td>`)
          .join('');
        return `<tr><td>${escapeHtml(row.projectLabel)}</td><td>${escapeHtml(row.typeName)}</td>${cellsHtml}<td style='text-align:right'><b>${Number(total.toFixed(2))}</b></td></tr>`;
      })
      .join('');

    const htmlBody = `
      <div style='font-family:Verdana; font-size:12px;'>
        <p>Hello Vu,</p>
        <p>${escapeHtml(params.ownerName)} submitted a timesheet.</p>
        <p><b>Week:</b> ${params.week} / ${params.year} (${fmtDate(params.monday)} - ${fmtDate(sunday)})</p>
        <table border='1' cellpadding='6' cellspacing='0' style='border-collapse:collapse;'>
          <tr><th>Project</th><th>Type</th>${head}<th>Total</th></tr>
          ${rowsHtml}
        </table>
        <p>Please review the hours.</p>
        <p>Best Regards,</p>
      </div>`;

    return sendGraphMail({
      to: params.toEmail,
      subject: `[TIMESHEET] ${params.ownerName} - W${params.week} ${params.year}`,
      htmlBody,
    });
  },

  async sendLeaveRequest(params: {
    toEmail: string;
    ccEmails?: string[];
    applicantName: string;
    approverName: string;
    kind: string;
    whenText: string;
    hoursText: string;
    reason: string;
  }): Promise<GraphMailResult> {
    if (!params.toEmail) return { sent: false, reason: 'no_recipient' };
    const htmlBody = `
      <div style='font-family:Segoe UI, Helvetica, Arial, sans-serif; font-size:13px; color:#1e293b; line-height:1.6;'>
        <p>Dear <b>${escapeHtml(params.approverName)}</b>,</p>
        <p>I would like to submit a leave request with the following details:</p>
        <div style='background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 16px; margin:12px 0;'>
          <table style='border-collapse:collapse; width:100%; font-size:13px;'>
            <tr><td style='padding:6px 0; width:130px; color:#64748b; font-weight:600;'>Employee:</td><td style='padding:6px 0; color:#0f172a; font-weight:600;'>${escapeHtml(params.applicantName)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Leave Type:</td><td style='padding:6px 0; color:#0f172a;'>${escapeHtml(params.kind)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Time:</td><td style='padding:6px 0; color:#0f172a; font-weight:600;'>${escapeHtml(params.whenText)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Duration:</td><td style='padding:6px 0; color:#0f172a;'>${escapeHtml(params.hoursText)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Reason:</td><td style='padding:6px 0; color:#0f172a;'>${escapeHtml(params.reason)}</td></tr>
          </table>
        </div>
        <p>Please review and approve my request.</p>
        <p style='margin-top:20px;'>Best Regards,<br/><b>${escapeHtml(params.applicantName)}</b></p>
      </div>`;

    return sendGraphMail({
      to: params.toEmail,
      cc: params.ccEmails,
      subject: `[LEAVE APPLICATION] Leave Request - ${params.applicantName}`,
      htmlBody,
    });
  },

  async sendLeaveApproved(params: {
    toEmail: string;
    ccEmails?: string[];
    applicantName: string;
    approverName: string;
    kind: string;
    whenText: string;
    hoursText: string;
    reason: string;
  }): Promise<GraphMailResult> {
    if (!params.toEmail) return { sent: false, reason: 'no_recipient' };
    const htmlBody = `
      <div style='font-family:Segoe UI, Helvetica, Arial, sans-serif; font-size:13px; color:#1e293b; line-height:1.6;'>
        <p>Dear <b>${escapeHtml(params.applicantName)}</b>,</p>
        <p>Your leave request has been <span style='color:#15803d; font-weight:bold;'>APPROVED</span> with details as follows:</p>
        <div style='background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 16px; margin:12px 0;'>
          <table style='border-collapse:collapse; width:100%; font-size:13px;'>
            <tr><td style='padding:6px 0; width:130px; color:#64748b; font-weight:600;'>Employee:</td><td style='padding:6px 0; color:#0f172a; font-weight:600;'>${escapeHtml(params.applicantName)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Approved by:</td><td style='padding:6px 0; color:#0f172a; font-weight:600;'>${escapeHtml(params.approverName)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Leave Type:</td><td style='padding:6px 0; color:#0f172a;'>${escapeHtml(params.kind)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Time:</td><td style='padding:6px 0; color:#0f172a; font-weight:600;'>${escapeHtml(params.whenText)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Duration:</td><td style='padding:6px 0; color:#0f172a;'>${escapeHtml(params.hoursText)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Reason:</td><td style='padding:6px 0; color:#0f172a;'>${escapeHtml(params.reason)}</td></tr>
            <tr><td style='padding:6px 0; color:#64748b; font-weight:600;'>Status:</td><td style='padding:6px 0; color:#15803d; font-weight:bold;'>Approved</td></tr>
          </table>
        </div>
        <p>This automated email serves as official confirmation of the leave approval.</p>
        <p style='margin-top:20px;'>Best Regards,<br/><b>${escapeHtml(params.approverName)}</b></p>
      </div>`;

    return sendGraphMail({
      to: params.toEmail,
      cc: params.ccEmails,
      subject: `[LEAVE APPROVED] Leave Request Approved - ${params.applicantName}`,
      htmlBody,
    });
  },
};
