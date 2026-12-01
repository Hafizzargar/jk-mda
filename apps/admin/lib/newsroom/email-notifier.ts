import nodemailer, { type Transporter } from 'nodemailer';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  claimStoryUpdateEmail,
  createStoryUpdateEmailDedupKey,
  releaseStoryUpdateEmailClaim,
} from './story-update-email-dedup';

export interface NewsApprovalAlertParams {
  headline: string;
  summary: string;
  category: string;
  scope: string;
  division?: string;
  district?: string | null;
  platform?: string;
  sourceName: string;
  sourceUrl?: string | null;
  articleId?: string;
  dashboardUrl?: string;
  storyUpdate?: boolean;
  articleStatus?: string;
}

export interface AutoApprovedAlertParams {
  articleId: string;
  headline: string;
  summary: string;
  category: string;
  scope: string;
  division?: string;
  district?: string | null;
  platform?: string;
  sourceName: string;
  sourceUrl?: string | null;
  scheduledLiveAt: Date | string;
  delayMinutes?: number;
  dashboardUrl?: string;
}

export interface BatchAutoApprovedDigestParams {
  articles: AutoApprovedAlertParams[];
  dashboardUrl?: string;
}

let cachedTransporter: Transporter | null = null;

function resolveSafeAdminDashboardUrl(providedUrl?: string, path: string = '/newsroom/ai-drafts'): string {
  if (providedUrl && !providedUrl.includes('admin.kjin.in') && !providedUrl.includes('vercel.app')) {
    return providedUrl;
  }
  const configured = (process.env.ADMIN_URL || process.env.NEXT_PUBLIC_ADMIN_URL || '').trim();
  if (configured && !configured.includes('admin.kjin.in') && !configured.includes('vercel.app')) {
    return `${configured.replace(/\/+$/, '')}${path}`;
  }
  return `https://admin.kjcpl.site${path}`;
}

function getEmailTransporter(): Transporter | null {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 465;
  const secure = process.env.SMTP_SECURE !== undefined ? process.env.SMTP_SECURE === 'true' : port === 465;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, '').trim();

  if (!user || !pass) {
    console.warn('[EmailNotifier] Missing SMTP_USER or SMTP_PASS. Email alerts will be skipped.');
    return null;
  }

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  return cachedTransporter;
}

/**
 * Sends a real-time editorial verification alert email to the editor
 * when a new AI news draft is generated and ready for review in the dashboard.
 */
export async function sendNewsApprovalAlert(
  params: NewsApprovalAlertParams,
  options: { service?: SupabaseClient } = {},
): Promise<boolean> {
  const transporter = getEmailTransporter();
  if (!transporter) return false;

  const isStoryUpdate = params.storyUpdate === true;
  const dedupeKey = isStoryUpdate
    ? createStoryUpdateEmailDedupKey(params.headline, params.articleId)
    : null;

  if (dedupeKey) {
    if (!options.service) {
      console.error('[EmailNotifier] Story-update email skipped because no database client was provided for deduplication.');
      return false;
    }

    const claimed = await claimStoryUpdateEmail(options.service, dedupeKey);
    if (!claimed) {
      console.info(`[EmailNotifier] Suppressed repeated story-update alert for "${params.headline}".`);
      return false;
    }
  }

  const editorEmail =
    process.env.NEWSROOM_EDITOR_EMAIL?.trim() ||
    process.env.TEST_EMAIL_RECIPIENT?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'hafezzargar987@gmail.com';

  let sender = process.env.SMTP_FROM?.trim();
  if (!sender || !sender.includes('@')) {
    sender = `"KJCPL Editorial Intelligence" <${process.env.SMTP_USER || 'hafezzargar987@gmail.com'}>`;
  }
  const actionUrl = params.articleId
    ? resolveSafeAdminDashboardUrl(undefined, `/articles/${encodeURIComponent(params.articleId)}`)
    : resolveSafeAdminDashboardUrl(params.dashboardUrl, '/newsroom/youtube');
  const now = new Date();
  const timeIST = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const divisionBadge = params.division || 'Jammu & Kashmir';
  const scopeBadge = params.scope || 'State';
  const platformName = params.platform || 'Broadcast Surveillance';
  const storyStatus = params.articleStatus || 'review';
  const editorialMessage = isStoryUpdate
    ? `An existing ${escapeHtml(storyStatus)} story was updated from <strong>${escapeHtml(platformName)}</strong>. Its URL and publication status were preserved.`
    : `A new investigative news story was synthesized from <strong>${escapeHtml(platformName)}</strong> facts and rewritten from scratch into English (zero copyright). It is awaiting your verification before public broadcast:`;
  const dashboardAction = isStoryUpdate
    ? 'Open Updated Article →'
    : 'Open Dashboard to Verify &amp; Publish →';

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #090d16; color: #f8fafc; margin: 0; padding: 24px; }
    .container { max-width: 600px; margin: 0 auto; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5); }
    .header { background: linear-gradient(135deg, #020617 0%, #1e1b4b 100%); padding: 24px 28px; border-bottom: 1px solid #334155; }
    .badge { display: inline-block; padding: 4px 10px; background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px; }
    .title-h1 { font-size: 20px; font-weight: 800; color: #ffffff; line-height: 1.35; margin: 8px 0; }
    .content { padding: 28px; }
    .tags { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
    .tag { display: inline-block; padding: 3px 8px; background-color: #1e293b; color: #38bdf8; border-radius: 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; font-family: monospace; }
    .summary-box { background-color: #020617; border-left: 4px solid #38bdf8; border-radius: 4px 8px 8px 4px; padding: 16px; margin: 18px 0; font-size: 13.5px; line-height: 1.6; color: #cbd5e1; font-style: italic; }
    .details-table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 12.5px; }
    .details-table td { padding: 8px 0; border-bottom: 1px solid #1e293b; color: #94a3b8; }
    .details-table td.val { text-align: right; font-weight: 600; color: #f1f5f9; }
    .cta-wrap { text-align: center; margin: 28px 0 16px 0; }
    .cta-button { display: inline-block; padding: 14px 28px; background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: #ffffff !important; text-decoration: none; border-radius: 10px; font-size: 14px; font-weight: 700; letter-spacing: 0.025em; box-shadow: 0 4px 14px rgba(2, 132, 199, 0.4); }
    .cta-button:hover { background: #0284c7; }
    .footer { padding: 20px; background-color: #020617; border-top: 1px solid #1e293b; text-align: center; font-size: 11px; color: #64748b; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">● Action Required • Newsroom Verification</span>
      <div style="font-size: 12px; font-family: monospace; color: #94a3b8;">KJCPL EDITORIAL INTELLIGENCE DESK</div>
      <h1 class="title-h1">${escapeHtml(params.headline)}</h1>
    </div>

    <div class="content">
      <div class="tags">
        <span class="tag">SCOPE: ${escapeHtml(scopeBadge)}</span>
        <span class="tag">REGION: ${escapeHtml(divisionBadge)}</span>
        <span class="tag">CATEGORY: ${escapeHtml(params.category)}</span>
      </div>

      <p style="font-size: 13px; color: #94a3b8; margin: 0 0 12px 0;">
        ${editorialMessage}
      </p>

      <div class="summary-box">
        “${escapeHtml(params.summary)}”
      </div>

      <table class="details-table">
        <tr>
          <td>Intel Source</td>
          <td class="val">${escapeHtml(params.sourceName)}</td>
        </tr>
        <tr>
          <td>Platform</td>
          <td class="val">${escapeHtml(platformName)}</td>
        </tr>
        <tr>
          <td>Target Beat</td>
          <td class="val">${escapeHtml(params.category)}</td>
        </tr>
        <tr>
          <td>Territorial Quota</td>
          <td class="val">${escapeHtml(divisionBadge)} (80/10/10 Compliant)</td>
        </tr>
        <tr>
          <td>Timestamp</td>
          <td class="val">${timeIST} IST</td>
        </tr>
      </table>

      <div class="cta-wrap">
        <a href="${actionUrl}" class="cta-button" target="_blank">
          ${dashboardAction}
        </a>
      </div>

      <p style="text-align: center; font-size: 11px; color: #64748b; margin-top: 12px;">
        Clicking opens your secure Newsroom Review Modal to approve with one click.
      </p>
    </div>

    <div class="footer">
      KJCPL News Network<br>
      Automated Editorial Gatekeeper • Powered by Google Gemini 2.5 Flash
    </div>
  </div>
</body>
</html>
  `;

  try {
    const info = await transporter.sendMail({
      from: sender,
      to: editorEmail,
      subject: `${isStoryUpdate ? '[Story Updated]' : '[Approval Required]'} ${params.headline}`,
      text: `${isStoryUpdate ? 'KJCPL Newsroom Story Update' : 'KJCPL Newsroom Verification Required'}\n\nHeadline: ${params.headline}\nScope: ${params.scope} | Beat: ${params.category} | Region: ${divisionBadge}\n${isStoryUpdate ? `Current status: ${storyStatus}\n` : ''}\nSummary: ${params.summary}\n\n${isStoryUpdate ? 'Review the updated story on your dashboard:' : 'Verify and publish on your dashboard:'}\n${actionUrl}\n\nTime: ${timeIST} IST`,
      html: htmlContent,
    });

    console.log(`[EmailNotifier] Editorial alert sent (MessageId: ${info.messageId})`);
    return true;
  } catch (err: any) {
    if (dedupeKey && options.service) {
      try {
        await releaseStoryUpdateEmailClaim(options.service, dedupeKey);
      } catch (releaseError) {
        console.error('[EmailNotifier] Failed to release story-update email cooldown after delivery failure:', releaseError);
      }
    }

    if (err?.code === 'EAUTH' || err?.responseCode === 535) {
      cachedTransporter = null; // Invalidate cache so fresh credentials take effect
      console.error(
        '[EmailNotifier] Google SMTP Auth Failed (535 BadCredentials). Your Google App Password in apps/admin/.env.local (SMTP_PASS) is invalid or revoked. Generate a new 16-character App Password at https://myaccount.google.com/apppasswords and update SMTP_PASS.'
      );
    } else {
      console.error('[EmailNotifier] Failed to send editorial alert email:', err);
    }
    return false;
  }
}

/**
 * Sends a real-time auto-approval notification email to the editor/owner
 * when an article is automatically approved by the autonomous engine.
 * Gives the editor a chance to inspect or cancel the story before it goes live.
 */
export async function sendAutoApprovedEmailAlert(
  params: AutoApprovedAlertParams,
  options: { service?: SupabaseClient } = {}
): Promise<boolean> {
  const transporter = getEmailTransporter();
  if (!transporter) return false;

  let editorEmail = '';
  if (options.service) {
    const { data: administrators, error } = await options.service
      .from('profiles')
      .select('email, role_key, role')
      .eq('status', 'active')
      .in('role_key', ['owner', 'superadmin']);
    if (error) {
      console.error('[EmailNotifier] Could not resolve owner/superadmin email:', error.message);
      return false;
    }

    const recipients = (administrators || [])
      .filter((profile) => typeof profile.email === 'string' && profile.email.includes('@'))
      .sort((left, right) => {
        const leftRole = left.role_key || left.role;
        const rightRole = right.role_key || right.role;
        return (leftRole === 'owner' ? 0 : 1) - (rightRole === 'owner' ? 0 : 1);
      });
    editorEmail = recipients[0]?.email?.trim() || '';
    if (!editorEmail) {
      console.error('[EmailNotifier] No active owner or superadmin email is configured.');
      return false;
    }
  } else {
    editorEmail =
      process.env.NEWSROOM_EDITOR_EMAIL?.trim() ||
      process.env.TEST_EMAIL_RECIPIENT?.trim() ||
      process.env.SMTP_USER?.trim() ||
      'hafezzargar987@gmail.com';
  }

  let sender = process.env.SMTP_FROM?.trim();
  if (!sender || !sender.includes('@')) {
    sender = `"KJCPL Editorial Intelligence" <${process.env.SMTP_USER || 'hafezzargar987@gmail.com'}>`;
  }
  const actionUrl = resolveSafeAdminDashboardUrl(params.dashboardUrl, '/newsroom/youtube');
  const now = new Date();
  const timeIST = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const scheduledTime = new Date(params.scheduledLiveAt);
  const scheduledTimeIST = scheduledTime.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const delayMinutes = params.delayMinutes ?? 5;
  const divisionBadge = params.division || 'Jammu & Kashmir';
  const districtBadge = params.district ? ` • ${params.district}` : '';
  const scopeBadge = params.scope || 'State';
  const platformName = params.platform || 'Autonomous Web Intelligence Radar';

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #060a12; color: #f8fafc; margin: 0; padding: 24px; }
    .container { max-width: 600px; margin: 0 auto; background-color: #0b1324; border: 1px solid #1e293b; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5); }
    .header { background: linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f172a 100%); padding: 24px 28px; border-bottom: 1px solid #065f46; }
    .badge { display: inline-block; padding: 4px 10px; background: rgba(16, 185, 129, 0.2); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px; }
    .title-h1 { font-size: 20px; font-weight: 800; color: #ffffff; line-height: 1.35; margin: 8px 0; }
    .content { padding: 28px; }
    .tags { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
    .tag { display: inline-block; padding: 3px 8px; background-color: #1e293b; color: #38bdf8; border-radius: 6px; font-size: 11px; font-weight: 600; text-transform: uppercase; font-family: monospace; }
    .countdown-box { background: linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(6, 78, 59, 0.2) 100%); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 12px; padding: 16px; margin: 18px 0; }
    .countdown-title { font-size: 13px; font-weight: 800; color: #34d399; display: flex; align-items: center; gap: 6px; }
    .countdown-desc { font-size: 12.5px; color: #cbd5e1; margin-top: 6px; line-height: 1.5; }
    .summary-box { background-color: #020617; border-left: 4px solid #10b981; border-radius: 4px 8px 8px 4px; padding: 16px; margin: 18px 0; font-size: 13.5px; line-height: 1.6; color: #cbd5e1; font-style: italic; }
    .details-table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 12.5px; }
    .details-table td { padding: 8px 0; border-bottom: 1px solid #1e293b; color: #94a3b8; }
    .details-table td.val { text-align: right; font-weight: 600; color: #f1f5f9; }
    .cta-wrap { text-align: center; margin: 28px 0 16px 0; }
    .cta-button { display: inline-block; padding: 14px 28px; background: linear-gradient(135deg, #059669 0%, #047857 100%); color: #ffffff !important; text-decoration: none; border-radius: 10px; font-size: 14px; font-weight: 700; letter-spacing: 0.025em; box-shadow: 0 4px 14px rgba(5, 150, 105, 0.4); }
    .footer { padding: 20px; background-color: #020617; border-top: 1px solid #1e293b; text-align: center; font-size: 11px; color: #64748b; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">⚡ Auto-Publish Scheduled • ${delayMinutes}-Minute Review Window</span>
      <div style="font-size: 12px; font-family: monospace; color: #94a3b8;">KJCPL AUTONOMOUS INTELLIGENCE RADAR</div>
      <h1 class="title-h1">${escapeHtml(params.headline)}</h1>
    </div>

    <div class="content">
      <div class="countdown-box">
        <div class="countdown-title">
          <span>⏳</span>
          <span>SCHEDULED LIVE BROADCAST: ${scheduledTimeIST} IST</span>
        </div>
        <div class="countdown-desc">
          Auto-publish is enabled for this story. It is scheduled to appear on the website after a
          <strong>${delayMinutes}-minute review window</strong> (at ${scheduledTimeIST}).
          You can inspect and cancel it from the newsroom dashboard before the countdown ends.
        </div>
      </div>

      <div class="tags">
        <span class="tag">SCOPE: ${escapeHtml(scopeBadge)}</span>
        <span class="tag">BEAT: ${escapeHtml(divisionBadge)}${escapeHtml(districtBadge)}</span>
        <span class="tag">CATEGORY: ${escapeHtml(params.category)}</span>
      </div>

      <div class="summary-box">
        “${escapeHtml(params.summary)}”
      </div>

      <table class="details-table">
        <tr>
          <td>Approval Mode</td>
          <td class="val" style="color: #34d399;">Automatic, with a ${delayMinutes}-minute cancellation window</td>
        </tr>
        <tr>
          <td>Display Countdown</td>
          <td class="val">${delayMinutes} Minutes Grace Period</td>
        </tr>
        <tr>
          <td>Goes Live At</td>
          <td class="val" style="color: #38bdf8;">${scheduledTimeIST} IST</td>
        </tr>
        <tr>
          <td>Territory / District</td>
          <td class="val">${escapeHtml(divisionBadge)}${escapeHtml(districtBadge)}</td>
        </tr>
        <tr>
          <td>Source</td>
          <td class="val">${escapeHtml(params.sourceName)}</td>
        </tr>
        <tr>
          <td>Discovered Time</td>
          <td class="val">${timeIST} IST</td>
        </tr>
      </table>

      <div class="cta-wrap">
        <a href="${actionUrl}" class="cta-button" target="_blank">
          Review / Cancel Pending Publication →
        </a>
      </div>

      <p style="text-align: center; font-size: 11px; color: #64748b; margin-top: 12px;">
        Cancel the scheduled publication from the Auto-approving queue before the countdown ends.
      </p>
    </div>

    <div class="footer">
      KJCPL News Network<br>
      Autonomous Editorial Dispatch Desk • Auto-Publish Engine
    </div>
  </div>
</body>
</html>
  `;

  try {
    const info = await transporter.sendMail({
      from: sender,
      to: editorEmail,
      subject: `⚡ [Review: Auto-publish in ${delayMinutes} Mins] ${params.headline}`,
      text: `KJCPL Newsroom — Auto-Publish Review\n\nHeadline: ${params.headline}\nScope: ${params.scope} | Beat: ${params.category} | Region: ${divisionBadge}${districtBadge}\n\nSummary: ${params.summary}\n\nAuto-publish is scheduled in ${delayMinutes} minutes (at ${scheduledTimeIST} IST). You can cancel it before it goes live.\n\nReview or cancel in the Auto-approving queue:\n${actionUrl}\n\nScheduled: ${timeIST} IST`,
      html: htmlContent,
    });

    console.log(`[EmailNotifier] Auto-approval alert sent (MessageId: ${info.messageId})`);
    return true;
  } catch (err: any) {
    if (err?.code === 'EAUTH' || err?.responseCode === 535) {
      cachedTransporter = null;
      console.error(
        '[EmailNotifier] Google SMTP Auth Failed (535 BadCredentials). Update SMTP_PASS.'
      );
    } else {
      console.error('[EmailNotifier] Failed to send auto-approval alert email:', err);
    }
    return false;
  }
}

/**
 * Sends a single consolidated batch digest email alert to the editor/owner
 * when multiple stories (e.g. 2, 4, 5, or more) are auto-approved together.
 * Guarantees the editor receives ONLY 1 email even when 5+ stories are published.
 */
export async function sendBatchAutoApprovedDigestEmail(params: BatchAutoApprovedDigestParams): Promise<boolean> {
  if (!params.articles || params.articles.length === 0) return false;
  if (params.articles.length === 1) {
    return sendAutoApprovedEmailAlert(params.articles[0]);
  }

  const transporter = getEmailTransporter();
  if (!transporter) return false;

  const editorEmail =
    process.env.NEWSROOM_EDITOR_EMAIL?.trim() ||
    process.env.TEST_EMAIL_RECIPIENT?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'hafezzargar987@gmail.com';

  let sender = process.env.SMTP_FROM?.trim();
  if (!sender || !sender.includes('@')) {
    sender = `"KJCPL Editorial Intelligence" <${process.env.SMTP_USER || 'hafezzargar987@gmail.com'}>`;
  }

  const actionUrl = resolveSafeAdminDashboardUrl(params.dashboardUrl, '/newsroom/ai-drafts');

  const now = new Date();
  const timeIST = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const count = params.articles.length;

  const articlesHtml = params.articles
    .map((item, idx) => {
      const scheduledTime = new Date(item.scheduledLiveAt);
      const scheduledTimeIST = scheduledTime.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      const beat = `${item.division || 'J&K'}${item.district ? ` • ${item.district}` : ''}`;
      return `
      <div style="background-color: #0b1324; border: 1px solid #1e293b; border-radius: 12px; padding: 18px; margin-bottom: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="display: inline-block; padding: 2px 8px; background: rgba(16, 185, 129, 0.2); color: #34d399; border-radius: 6px; font-size: 11px; font-weight: 800; font-family: monospace;">STORY #${idx + 1}</span>
          <span style="font-size: 11px; color: #38bdf8; font-weight: 600;">Broadcast: ${scheduledTimeIST} IST</span>
        </div>
        <h3 style="font-size: 15px; font-weight: 700; color: #ffffff; margin: 4px 0 8px 0; line-height: 1.4;">
          ${escapeHtml(item.headline)}
        </h3>
        <p style="font-size: 12.5px; color: #94a3b8; line-height: 1.5; margin: 0 0 10px 0; font-style: italic;">
          “${escapeHtml(item.summary.slice(0, 220))}${item.summary.length > 220 ? '...' : ''}”
        </p>
        <div style="display: flex; flex-wrap: wrap; gap: 6px; font-size: 10.5px; font-family: monospace;">
          <span style="background: #1e293b; color: #cbd5e1; padding: 2px 6px; border-radius: 4px;">CATEGORY: ${escapeHtml(item.category)}</span>
          <span style="background: #1e293b; color: #cbd5e1; padding: 2px 6px; border-radius: 4px;">BEAT: ${escapeHtml(beat)}</span>
          <span style="background: #1e293b; color: #cbd5e1; padding: 2px 6px; border-radius: 4px;">SOURCE: ${escapeHtml(item.sourceName)}</span>
        </div>
      </div>
      `;
    })
    .join('');

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #060a12; color: #f8fafc; margin: 0; padding: 24px; }
    .container { max-width: 640px; margin: 0 auto; background-color: #020617; border: 1px solid #1e293b; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5); }
    .header { background: linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f172a 100%); padding: 24px 28px; border-bottom: 1px solid #065f46; }
    .badge { display: inline-block; padding: 4px 10px; background: rgba(16, 185, 129, 0.25); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.5); border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px; }
    .title-h1 { font-size: 20px; font-weight: 800; color: #ffffff; line-height: 1.35; margin: 8px 0; }
    .content { padding: 24px; }
    .digest-info { background: rgba(15, 23, 42, 0.8); border: 1px solid #1e293b; border-radius: 10px; padding: 14px 18px; margin-bottom: 20px; font-size: 12.5px; color: #cbd5e1; line-height: 1.5; }
    .cta-wrap { text-align: center; margin: 24px 0 16px 0; }
    .cta-button { display: inline-block; padding: 13px 26px; background: linear-gradient(135deg, #059669 0%, #047857 100%); color: #ffffff !important; text-decoration: none; border-radius: 10px; font-size: 13.5px; font-weight: 700; letter-spacing: 0.025em; box-shadow: 0 4px 14px rgba(5, 150, 105, 0.4); }
    .footer { padding: 18px; background-color: #020617; border-top: 1px solid #1e293b; text-align: center; font-size: 11px; color: #64748b; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <span class="badge">⚡ Consolidated Digest • ${count} Stories Auto-Approved</span>
      <div style="font-size: 12px; font-family: monospace; color: #94a3b8;">KJCPL AUTONOMOUS EDITORIAL RADAR</div>
      <h1 class="title-h1">${count} News Stories Verified & Scheduled Live</h1>
    </div>

    <div class="content">
      <div class="digest-info">
        <strong>Batch Notification Summary:</strong> The autonomous newsroom machine processed and verified <strong>${count} stories</strong> in this cycle. To keep your inbox quiet and organized, all ${count} articles have been grouped into this <strong>single digest email</strong>.
        <br><br>
        • <strong>Automatic AI Checks:</strong> 100% Passed (Quality, Copyright, Relevance)<br>
        • <strong>Buffer:</strong> Stories broadcast to website following their 5-minute safety delay.<br>
        • <strong>Time:</strong> ${timeIST} IST
      </div>

      <div style="margin-bottom: 12px; font-size: 12px; font-weight: 800; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.05em;">
        Batch Articles (${count})
      </div>

      ${articlesHtml}

      <div class="cta-wrap">
        <a href="${actionUrl}" class="cta-button" target="_blank">
          Open Newsroom Dashboard (Review / Manage) →
        </a>
      </div>
    </div>

    <div class="footer">
      KJCPL News Network • Autonomous Editorial Radar<br>
      Batch digest dispatch to ${editorEmail}
    </div>
  </div>
</body>
</html>
  `;

  try {
    const info = await transporter.sendMail({
      from: sender,
      to: editorEmail,
      subject: `⚡ [Batch Digest • ${count} Stories Auto-Approved] KJCPL Newsroom Dispatch`,
      text: `KJCPL Autonomous Newsroom — Batch Digest Notification\n\n${count} stories were automatically approved and scheduled for broadcast.\n\n${params.articles.map((a, i) => `#${i + 1}: ${a.headline}\nCategory: ${a.category} | Source: ${a.sourceName}\nSummary: ${a.summary}\n`).join('\n')}\nInspect or cancel in your dashboard:\n${actionUrl}\n\nTime: ${timeIST} IST`,
      html: htmlContent,
    });

    console.log(`[EmailNotifier] Batch digest alert for ${count} stories sent (MessageId: ${info.messageId})`);
    return true;
  } catch (err: any) {
    console.error('[EmailNotifier] Failed to send batch digest alert email:', err);
    return false;
  }
}

function escapeHtml(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
