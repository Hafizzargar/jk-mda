import nodemailer from 'nodemailer';
import crypto from 'node:crypto';

export interface SendInviteEmailParams {
  to: string;
  displayName: string;
  roleKey: string;
  temporaryPassword: string;
  loginUrl?: string;
  reason?: string;
}

export interface MailerResult {
  success: boolean;
  messageId?: string;
  error?: string;
  skipped?: boolean;
}

/**
 * Generates a cryptographically strong temporary password.
 * Guaranteed to have uppercase, lowercase, numbers, and special characters.
 */
export function generateSecurePassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const special = '!@#$%^&*_-+=';
  const all = upper + lower + digits + special;

  const bytes = crypto.randomBytes(length);
  const result: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    special[bytes[3] % special.length],
  ];

  for (let i = 4; i < length; i++) {
    result.push(all[bytes[i] % all.length]);
  }

  // Shuffle array using Fisher-Yates
  for (let i = result.length - 1; i > 0; i--) {
    const j = bytes[i % bytes.length] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result.join('');
}

const SMTP_CONNECT_TIMEOUT_MS = 5_000;
const SMTP_SOCKET_TIMEOUT_MS = 10_000;
const HTTP_MAIL_TIMEOUT_MS = 10_000;

interface TransporterSendOptions {
  from?: string;
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
}

interface TransporterAdapter {
  sendMail: (options: TransporterSendOptions) => Promise<{ messageId?: string }>;
}

function resolveResendFromAddress(requestedFrom?: string): string {
  const configured = process.env.RESEND_FROM?.trim();
  if (configured) return configured;
  const candidate = requestedFrom?.trim();
  if (candidate && !/@(?:gmail\.com|googlemail\.com|yahoo\.com|outlook\.com|hotmail\.com|kjcpl\.local)\b/i.test(candidate)) {
    return candidate;
  }
  return 'KJCPL Newsroom <onboarding@resend.dev>';
}

function normalizeRecipientList(to: string | string[]): string[] {
  const raw = Array.isArray(to) ? to : [to];
  return raw
    .flatMap((entry) => entry.split(','))
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Creates an HTTPS API or Nodemailer SMTP transporter using environment variables.
 * Render Free instances block outbound SMTP ports (25, 465, 587), so HTTPS providers
 * (RESEND_API_KEY or MAIL_WEBHOOK_URL) are preferred when configured.
 */
export function getMailTransporter(): TransporterAdapter | null {
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    return {
      async sendMail(options: TransporterSendOptions) {
        const recipients = normalizeRecipientList(options.to);
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resolveResendFromAddress(options.from),
            to: recipients,
            subject: options.subject,
            text: options.text,
            html: options.html,
          }),
          signal: AbortSignal.timeout(HTTP_MAIL_TIMEOUT_MS),
        });
        const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
        if (!response.ok) {
          throw new Error(data.message || `Resend HTTP ${response.status}`);
        }
        return { messageId: data.id };
      },
    };
  }

  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const webhookSecret = process.env.MAIL_WEBHOOK_SECRET?.trim();
    return {
      async sendMail(options: TransporterSendOptions) {
        const recipients = normalizeRecipientList(options.to);
        const response = await fetch(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...(webhookSecret ? { secret: webhookSecret } : {}),
            from: options.from,
            to: recipients.join(', '),
            subject: options.subject,
            text: options.text,
            html: options.html,
          }),
          signal: AbortSignal.timeout(HTTP_MAIL_TIMEOUT_MS),
        });
        const rawText = await response.text().catch(() => '');
        let parsed: { ok?: boolean; success?: boolean; messageId?: string; error?: string } = {};
        try {
          parsed = rawText ? JSON.parse(rawText) : {};
        } catch {
          parsed = {};
        }
        if (!response.ok || parsed.ok === false || parsed.success === false) {
          throw new Error(parsed.error || `Mail webhook HTTP ${response.status}`);
        }
        return { messageId: parsed.messageId || 'mail-webhook' };
      },
    };
  }

  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, '').trim();

  if (!user || !pass) {
    return null;
  }

  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 465;
  const secure = process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    connectionTimeout: SMTP_CONNECT_TIMEOUT_MS,
    greetingTimeout: SMTP_CONNECT_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: {
      user,
      pass,
    },
  });
}

/**
 * Sends an invitation email with login credentials to an invited employee.
 */
export async function sendEmployeeInviteEmail(params: SendInviteEmailParams): Promise<MailerResult> {
  const transporter = getMailTransporter();

  if (!transporter) {
    console.warn('[Mailer] SMTP credentials not configured (SMTP_USER or SMTP_PASS missing). Email sending skipped.');
    return {
      success: false,
      skipped: true,
      error: 'SMTP credentials not configured in environment variables.',
    };
  }

  const rawAdminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site').replace(/\/+$/, '');
  const defaultAdminUrl = rawAdminUrl.includes('admin.kjin.in') || rawAdminUrl.includes('vercel.app') ? 'https://admin.kjcpl.site' : rawAdminUrl;
  const loginUrl = params.loginUrl || `${defaultAdminUrl}/login`;
  const fromAddress = process.env.SMTP_FROM?.trim() || `"KJCPL Newsroom" <${process.env.SMTP_USER}>`;
  const mfaRequired = ['owner', 'superadmin', 'admin'].includes(params.roleKey.toLowerCase());

  const subject = `Welcome to KJCPL Newsroom — Your Account Credentials (${params.roleKey.toUpperCase()})`;

  const textContent = `
Hello ${params.displayName},

You have been invited to join the KJCPL Newsroom team as an employee.

Here are your account credentials to access the administrative portal:

Portal URL: ${loginUrl}
Email: ${params.to}
Temporary Password: ${params.temporaryPassword}
Assigned Role: ${params.roleKey}
${params.reason ? `Reason: ${params.reason}\n` : ''}
Next Steps:
1. Navigate to ${loginUrl}
2. Sign in using your email and temporary password.
3. Update your password upon initial sign in.${mfaRequired ? '\n4. Set up Multi-Factor Authentication (MFA/TOTP) with an authenticator app (Google Authenticator, Authy, or 1Password).' : ''}

Best regards,
KJCPL Newsroom Administration
`.trim();

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #020617; color: #f8fafc; margin: 0; padding: 24px; }
    .card { max-width: 580px; margin: 0 auto; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 16px; padding: 32px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.5); }
    .badge { display: inline-block; padding: 4px 12px; background: rgba(34, 211, 238, 0.1); color: #22d3ee; border: 1px solid rgba(34, 211, 238, 0.3); border-radius: 9999px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
    h1 { font-size: 24px; font-weight: 700; color: #ffffff; margin: 16px 0 8px 0; }
    p { font-size: 15px; line-height: 1.6; color: #cbd5e1; margin: 0 0 16px 0; }
    .credentials-box { background-color: #020617; border: 1px solid #334155; border-radius: 12px; padding: 20px; margin: 24px 0; }
    .credential-row { margin-bottom: 12px; }
    .credential-row:last-child { margin-bottom: 0; }
    .label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; display: block; margin-bottom: 4px; }
    .value { font-size: 16px; font-weight: 600; color: #ffffff; }
    .password-badge { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; background: #1e293b; padding: 6px 12px; border-radius: 6px; color: #38bdf8; letter-spacing: 0.05em; display: inline-block; border: 1px solid #38bdf8; font-size: 15px; }
    .btn { display: inline-block; background-color: #06b6d4; color: #020617; font-weight: 700; font-size: 15px; padding: 12px 28px; border-radius: 9999px; text-decoration: none; margin: 8px 0 24px 0; }
    .btn:hover { background-color: #22d3ee; }
    .notice { font-size: 13px; color: #94a3b8; border-top: 1px solid #1e293b; padding-top: 16px; margin-top: 24px; line-height: 1.5; }
    .footer { text-align: center; font-size: 12px; color: #64748b; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">KJCPL Newsroom</span>
    <h1>Welcome, ${params.displayName}</h1>
    <p>You have been invited to join the <strong>KJCPL Newsroom</strong> administrative portal as an <strong>${params.roleKey}</strong>.</p>
    
    <div class="credentials-box">
      <div class="credential-row">
        <span class="label">Portal URL</span>
        <span class="value"><a href="${loginUrl}" style="color: #38bdf8; text-decoration: none;">${loginUrl}</a></span>
      </div>
      <div class="credential-row">
        <span class="label">Login Email</span>
        <span class="value">${params.to}</span>
      </div>
      <div class="credential-row">
        <span class="label">Initial Password</span>
        <div class="password-badge">${params.temporaryPassword}</div>
      </div>
      <div class="credential-row">
        <span class="label">Assigned Role</span>
        <span class="value" style="text-transform: capitalize;">${params.roleKey}</span>
      </div>
    </div>

    <div style="text-align: center;">
      <a href="${loginUrl}" class="btn">Sign In to Dashboard</a>
    </div>

    <div class="notice">
      <strong>Important Security Instructions:</strong>
      <ul>
        <li>Sign in using your temporary password and update it immediately.</li>
        ${mfaRequired ? '<li><strong>Two-Factor Authentication (MFA):</strong> Your role requires Multi-Factor Authentication. Have an authenticator app ready (Google Authenticator, Authy, or 1Password) upon login.</li>' : ''}
        <li>Never share your credentials with anyone.</li>
      </ul>
    </div>
  </div>
  <div class="footer">
    &copy; ${new Date().getFullYear()} KJCPL Newsroom. All rights reserved.
  </div>
</body>
</html>
`.trim();

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: params.to,
      subject,
      text: textContent,
      html: htmlContent,
    });

    console.info(`[Mailer] Invitation email sent to ${params.to} (MessageId: ${info.messageId})`);
    return {
      success: true,
      messageId: info.messageId,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown mailer error';
    console.error(`[Mailer] Failed to send invitation email to ${params.to}:`, errorMessage);
    return {
      success: false,
      error: errorMessage,
    };
  }
}

export interface SendLoginAlertParams {
  to: string;
  displayName?: string;
  loginTime?: Date;
  ipAddress?: string;
  userAgent?: string;
  clientPlatform?: string;
  clientMobile?: boolean;
  logoutUrl?: string;
}

export interface ParsedClientTelemetry {
  deviceType: 'mobile' | 'tablet' | 'desktop' | 'unknown';
  deviceName: string;
  browserName: string;
  osName: string;
  deviceIcon: string;
  friendlySummary: string;
}

/**
 * Parses raw HTTP User-Agent strings and Sec-CH-UA client hints into clean,
 * human-readable device names, operating systems, and browser labels.
 * E.g. "📱 Android Phone • Google Chrome Mobile" or "💻 Windows PC / Laptop • Google Chrome"
 */
export function parseUserAgent(
  uaString?: string,
  hints?: { platform?: string; isMobile?: boolean }
): ParsedClientTelemetry {
  const ua = (uaString || '').trim();
  const hintPlatform = (hints?.platform || '').toLowerCase().trim();
  const hintMobile = hints?.isMobile;

  if (!ua || ua === 'Web Browser' || ua === 'Standard Browser') {
    if (hintPlatform.includes('android')) {
      return {
        deviceType: 'mobile',
        deviceName: 'Android Phone',
        browserName: 'Google Chrome Mobile',
        osName: 'Android',
        deviceIcon: '📱',
        friendlySummary: '📱 Android Phone • Google Chrome Mobile',
      };
    } else if (hintPlatform.includes('windows')) {
      return {
        deviceType: 'desktop',
        deviceName: 'Windows PC / Laptop',
        browserName: 'Web Browser',
        osName: 'Windows 11 / 10',
        deviceIcon: '💻',
        friendlySummary: '💻 Windows PC / Laptop • Web Browser',
      };
    } else if (hintPlatform.includes('ios') || hintPlatform.includes('iphone')) {
      return {
        deviceType: 'mobile',
        deviceName: 'Apple iPhone',
        browserName: 'Apple Safari Mobile',
        osName: 'iOS',
        deviceIcon: '📱',
        friendlySummary: '📱 Apple iPhone • Apple Safari Mobile',
      };
    }
    return {
      deviceType: 'unknown',
      deviceName: 'Web Browser / Unknown Device',
      browserName: 'Web Browser',
      osName: 'Unspecified OS',
      deviceIcon: '🌐',
      friendlySummary: 'Web Browser on Unknown Device',
    };
  }

  // 1. Detect Operating System & Version
  let osName = 'Unknown Operating System';
  if (/Android\s*([0-9]+(?:\.[0-9]+)*)?/i.test(ua) || hintPlatform === 'android') {
    const match = ua.match(/Android\s*([0-9]+(?:\.[0-9]+)*)?/i);
    osName = match && match[1] ? `Android ${match[1]}` : 'Android';
  } else if (/iPhone|iPad|iPod/i.test(ua) || hintPlatform === 'ios') {
    const match = ua.match(/OS\s*([0-9]+(?:[_.][0-9]+)*)/i);
    const ver = match && match[1] ? match[1].replace(/_/g, '.') : '';
    osName = ver ? `iOS ${ver}` : 'iOS';
  } else if (/Windows NT\s*([0-9]+(?:\.[0-9]+)*)/i.test(ua) || hintPlatform === 'windows') {
    const match = ua.match(/Windows NT\s*([0-9]+(?:\.[0-9]+)*)/i);
    const ntVer = match ? match[1] : '';
    if (ntVer === '10.0') osName = 'Windows 11 / 10';
    else if (ntVer === '6.3') osName = 'Windows 8.1';
    else if (ntVer === '6.2') osName = 'Windows 8';
    else if (ntVer === '6.1') osName = 'Windows 7';
    else osName = 'Windows';
  } else if (/Mac OS X|macOS/i.test(ua) || hintPlatform === 'macos' || hintPlatform === 'mac os x') {
    const match = ua.match(/(?:Mac OS X|macOS)\s*([0-9]+(?:[_.][0-9]+)*)?/i);
    const ver = match && match[1] ? match[1].replace(/_/g, '.') : '';
    osName = ver ? `macOS ${ver}` : 'macOS';
  } else if (/CrOS/i.test(ua) || hintPlatform === 'chrome os') {
    osName = 'ChromeOS';
  } else if (/Linux/i.test(ua) || hintPlatform === 'linux') {
    osName = 'Linux';
  }

  // 2. Detect Device Type and Friendly Device Name
  let deviceType: 'mobile' | 'tablet' | 'desktop' | 'unknown' = 'unknown';
  let deviceName = 'Unknown Device';
  let deviceIcon = '💻';

  if (/iPad/i.test(ua)) {
    deviceType = 'tablet';
    deviceName = 'Apple iPad';
    deviceIcon = '📟';
  } else if (/iPhone/i.test(ua)) {
    deviceType = 'mobile';
    deviceName = 'Apple iPhone';
    deviceIcon = '📱';
  } else if (/Android/i.test(ua) || hintPlatform === 'android') {
    if (/Mobile/i.test(ua) || hintMobile === true || !/Tablet/i.test(ua)) {
      deviceType = 'mobile';
      deviceName = 'Android Phone';
      deviceIcon = '📱';
    } else {
      deviceType = 'tablet';
      deviceName = 'Android Tablet';
      deviceIcon = '📟';
    }
  } else if (/Windows/i.test(ua) || hintPlatform === 'windows') {
    deviceType = 'desktop';
    deviceName = 'Windows PC / Laptop';
    deviceIcon = '💻';
  } else if (/Macintosh|Mac OS/i.test(ua) || hintPlatform === 'macos') {
    deviceType = 'desktop';
    deviceName = 'MacBook / Apple Mac';
    deviceIcon = '💻';
  } else if (/CrOS/i.test(ua) || hintPlatform === 'chrome os') {
    deviceType = 'desktop';
    deviceName = 'Chromebook Laptop';
    deviceIcon = '💻';
  } else if (/Linux/i.test(ua) || hintPlatform === 'linux') {
    deviceType = 'desktop';
    deviceName = 'Linux PC / Laptop';
    deviceIcon = '💻';
  } else if (/Mobile/i.test(ua) || hintMobile === true) {
    deviceType = 'mobile';
    deviceName = 'Mobile Smartphone';
    deviceIcon = '📱';
  } else {
    deviceType = 'desktop';
    deviceName = 'Desktop / Laptop';
    deviceIcon = '💻';
  }

  // 3. Detect Web Browser Name
  let browserName = 'Web Browser';
  const isMobile = deviceType === 'mobile' || deviceType === 'tablet';

  if (/(?:Edg|EdgA|EdgiOS)\/([0-9]+)/i.test(ua)) {
    browserName = isMobile ? 'Microsoft Edge Mobile' : 'Microsoft Edge';
  } else if (/SamsungBrowser\/([0-9]+)/i.test(ua)) {
    browserName = 'Samsung Internet';
  } else if (/(?:OPR|OPT|Opera)\/([0-9]+)/i.test(ua)) {
    browserName = isMobile ? 'Opera Mobile' : 'Opera Browser';
  } else if (/Brave/i.test(ua)) {
    browserName = isMobile ? 'Brave Browser Mobile' : 'Brave Browser';
  } else if (/(?:Firefox|FxiOS)\/([0-9]+)/i.test(ua)) {
    browserName = isMobile ? 'Mozilla Firefox Mobile' : 'Mozilla Firefox';
  } else if (/UCBrowser|UCWEB/i.test(ua)) {
    browserName = 'UC Browser';
  } else if (/(?:Chrome|CriOS)\/([0-9]+)/i.test(ua)) {
    browserName = isMobile ? 'Google Chrome Mobile' : 'Google Chrome';
  } else if (/Safari/i.test(ua) && !/Chrome|CriOS|Android/i.test(ua)) {
    browserName = isMobile ? 'Apple Safari Mobile' : 'Apple Safari';
  }

  const friendlySummary = `${deviceIcon} ${deviceName} • ${browserName}`;

  return {
    deviceType,
    deviceName,
    browserName,
    osName,
    deviceIcon,
    friendlySummary,
  };
}

/**
 * Sends a security alert email whenever a user signs into the administrative newsroom.
 * Includes exact IST & UTC timestamp, IP/User-Agent telemetry, and a one-click
 * action button to revoke and log out from all devices.
 */
export async function sendLoginAlertEmail(params: SendLoginAlertParams): Promise<MailerResult> {
  const transporter = getMailTransporter();

  if (!transporter) {
    console.warn('[Mailer] SMTP credentials not configured. Login alert skipped.');
    return {
      success: false,
      skipped: true,
      error: 'SMTP credentials not configured in environment variables.',
    };
  }

  const rawAdminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.kjcpl.site').replace(/\/+$/, '');
  const defaultAdminUrl = rawAdminUrl.includes('admin.kjin.in') || rawAdminUrl.includes('vercel.app') ? 'https://admin.kjcpl.site' : rawAdminUrl;
  const logoutUrl = params.logoutUrl || `${defaultAdminUrl}/auth/logout-all`;
  const fromAddress = process.env.SMTP_FROM?.trim() || `"KJCPL Newsroom" <${process.env.SMTP_USER}>`;
  const now = params.loginTime || new Date();
  const timeIST = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'medium' });
  const timeUTC = now.toUTCString();
  const name = params.displayName || params.to.split('@')[0];

  const clientInfo = parseUserAgent(params.userAgent, {
    platform: params.clientPlatform,
    isMobile: params.clientMobile,
  });

  const subject = `Security Alert: New Sign-in from ${clientInfo.deviceName} (${timeIST})`;

  const textContent = `
Hello ${name},

A new sign-in was detected on your KJCPL Newsroom account.

Login Details:
- Device: ${clientInfo.deviceName} (${clientInfo.deviceType.toUpperCase()})
- Web Browser: ${clientInfo.browserName}
- Operating System: ${clientInfo.osName}
- IP Address: ${params.ipAddress || 'Unavailable'}
- Time (IST): ${timeIST}
- Time (UTC): ${timeUTC}
- Raw Browser Data: ${params.userAgent || 'Standard Browser'}

If this was you, you can safely ignore this email.

DID NOT SIGN IN?
If you did not authorize this login, your account may be compromised. Click the link below immediately to revoke all active sessions and log out of all devices:
${logoutUrl}

After logging out, please sign in again and change your account password.

Best regards,
KJCPL Newsroom Security
`.trim();

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #020617; color: #f8fafc; margin: 0; padding: 24px; }
    .card { max-width: 580px; margin: 0 auto; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 16px; padding: 32px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.5); }
    .badge { display: inline-block; padding: 4px 12px; background: rgba(245, 158, 11, 0.1); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 9999px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
    h1 { font-size: 22px; font-weight: 700; color: #ffffff; margin: 16px 0 8px 0; }
    p { font-size: 14px; line-height: 1.6; color: #cbd5e1; margin: 0 0 16px 0; }
    .info-box { background-color: #020617; border: 1px solid #334155; border-radius: 12px; padding: 18px; margin: 20px 0; }
    .info-row { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #1e293b; font-size: 13px; }
    .info-row:last-child { border-bottom: none; }
    .label { color: #94a3b8; font-weight: 500; }
    .value { color: #f8fafc; font-weight: 600; text-align: right; }
    .btn-danger { display: inline-block; background-color: #ef4444; color: #ffffff; font-weight: 700; font-size: 14px; padding: 12px 28px; border-radius: 9999px; text-decoration: none; margin: 8px 0 20px 0; text-align: center; }
    .btn-danger:hover { background-color: #dc2626; }
    .notice { font-size: 12px; color: #94a3b8; border-top: 1px solid #1e293b; padding-top: 16px; margin-top: 20px; line-height: 1.5; }
    .footer { text-align: center; font-size: 12px; color: #64748b; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">🔔 Security Notification</span>
    <h1>New Sign-in Detected</h1>
    <p>Hello <strong>${name}</strong>,</p>
    <p>A new sign-in was recorded on your <strong>KJCPL Newsroom</strong> administrative portal.</p>
    
    <div class="info-box">
      <div class="info-row">
        <span class="label">Device</span>
        <span class="value" style="color: #38bdf8; font-size: 14px; font-weight: 700;">${clientInfo.deviceIcon} ${clientInfo.deviceName}</span>
      </div>
      <div class="info-row">
        <span class="label">Web Browser</span>
        <span class="value" style="color: #34d399; font-weight: 600;">🌐 ${clientInfo.browserName}</span>
      </div>
      <div class="info-row">
        <span class="label">Operating System</span>
        <span class="value" style="color: #f1f5f9;">${clientInfo.osName}</span>
      </div>
      <div class="info-row">
        <span class="label">IP Address</span>
        <span class="value">${params.ipAddress || 'Unavailable'}</span>
      </div>
      <div class="info-row">
        <span class="label">Date & Time (IST)</span>
        <span class="value" style="color: #38bdf8;">${timeIST}</span>
      </div>
      <div class="info-row">
        <span class="label">Date & Time (UTC)</span>
        <span class="value">${timeUTC}</span>
      </div>
      <div class="info-row">
        <span class="label">Account Email</span>
        <span class="value">${params.to}</span>
      </div>
    </div>

    ${params.userAgent ? `
    <details style="margin: 8px 0 16px 0; font-size: 11px; color: #64748b; cursor: pointer;">
      <summary style="outline: none;">Raw Browser Technical Data</summary>
      <div style="font-family: ui-monospace, monospace; margin-top: 6px; padding: 8px; background: rgba(0,0,0,0.3); border-radius: 6px; word-break: break-all; color: #94a3b8; font-size: 10px;">
        ${params.userAgent}
      </div>
    </details>
    ` : ''}

    <p style="font-size: 13px; color: #94a3b8;">
      If this was you, you can safely disregard this message.
    </p>

    <div style="background-color: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 12px; padding: 20px; margin: 20px 0; text-align: center;">
      <p style="color: #fca5a5; font-size: 13px; font-weight: 600; margin-bottom: 12px;">
        Don't recognize this sign-in? Your account may be compromised.
      </p>
      <a href="${logoutUrl}" class="btn-danger">
        🚪 Log Out of All Devices
      </a>
      <p style="font-size: 11px; color: #94a3b8; margin: 8px 0 0 0;">
        Clicking will immediately terminate all active sessions across all devices and phones.
      </p>
    </div>

    <div class="notice">
      After signing out of all devices, please sign in with your password and immediately navigate to <strong>Profile & Settings</strong> to update your password.
    </div>
  </div>
  <div class="footer">
    &copy; ${now.getFullYear()} KJCPL Newsroom Security &bull; Automated Telemetry Alert
  </div>
</body>
</html>
`.trim();

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: params.to,
      subject,
      text: textContent,
      html: htmlContent,
    });

    console.info(`[Mailer] Login alert email sent to ${params.to} (MessageId: ${info.messageId})`);
    return {
      success: true,
      messageId: info.messageId,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown mailer error';
    console.error(`[Mailer] Failed to send login alert email to ${params.to}:`, errorMessage);
    return {
      success: false,
      error: errorMessage,
    };
  }
}

export interface SendMfaResetEmailParams {
  to: string;
  displayName: string;
  code: string;
}

export async function sendMfaResetEmail(params: SendMfaResetEmailParams): Promise<MailerResult> {
  const transporter = getMailTransporter();
  if (!transporter) {
    return { success: false, error: 'SMTP transporter not configured' };
  }

  const fromAddress = process.env.SMTP_FROM || 'KJCPL Newsroom <hafezzargar987@gmail.com>';
  const subject = `Your KJCPL MFA Reset Code: ${params.code}`;
  const textContent = `Hello ${params.displayName},\n\nA request was made to reset your Two-Factor Authentication (MFA) device for your KJCPL account.\n\nYour 6-digit recovery code is:\n\n${params.code}\n\nThis code expires in 15 minutes. If you did not request this, please notify newsroom security immediately.`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>MFA Reset Code</title></head>
<body style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #1e293b;">
  <div style="max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; padding: 24px;">
    <h2 style="color: #0f172a; margin-top: 0;">Two-Factor Authentication Reset</h2>
    <p>Hello <strong>${params.displayName}</strong>,</p>
    <p>A request was received to reset the authenticator app on your account (<strong>${params.to}</strong>).</p>
    <div style="background: #f1f5f9; border-radius: 8px; padding: 16px; text-align: center; margin: 24px 0;">
      <span style="font-size: 32px; font-weight: bold; font-family: monospace; letter-spacing: 6px; color: #0284c7;">${params.code}</span>
      <p style="font-size: 11px; color: #64748b; margin: 8px 0 0 0;">Valid for 15 minutes</p>
    </div>
    <p style="font-size: 12px; color: #64748b;">
      Entering this code will unlink your old authenticator device and present you with a fresh QR code to scan. If you did not request this, please contact your administrator immediately.
    </p>
  </div>
</body>
</html>
  `.trim();

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: params.to,
      subject,
      text: textContent,
      html: htmlContent,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown mailer error';
    return { success: false, error: errorMessage };
  }
}

export interface SendLoginOtpEmailParams {
  to: string;
  displayName: string;
  code: string;
}

export async function sendLoginOtpEmail(params: SendLoginOtpEmailParams): Promise<MailerResult> {
  const transporter = getMailTransporter();
  if (!transporter) {
    return { success: false, error: 'SMTP transporter not configured' };
  }

  const fromAddress = process.env.SMTP_FROM || `"KJCPL Newsroom" <${process.env.SMTP_USER || 'hafezzargar987@gmail.com'}>`;
  const subject = `Your KJCPL Newsroom Verification Code: ${params.code}`;
  const textContent = `Hello ${params.displayName},\n\nYour 6-digit login verification code is:\n\n${params.code}\n\nThis code is valid for 10 minutes.\n\nIf you did not request this, please secure your account immediately.\n\nKJCPL Newsroom`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>KJCPL Newsroom Verification Code</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #060a12; padding: 32px 16px; color: #f8fafc; margin: 0;">
  <div style="max-width: 480px; margin: 0 auto; background: #0c192d; border-radius: 16px; border: 1px solid rgba(56,189,248,0.2); padding: 32px; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
    <div style="margin-bottom: 24px;">
      <span style="font-weight: 800; font-size: 20px; color: #38bdf8; letter-spacing: -0.02em;">KJCPL Newsroom</span>
    </div>
    <h2 style="color: #ffffff; margin: 0 0 8px 0; font-size: 22px; font-weight: 800;">Login Verification Code</h2>
    <p style="color: #94a3b8; font-size: 14px; margin: 0 0 24px 0; line-height: 1.5;">Hello <strong>${params.displayName}</strong>,<br>Use the 6-digit code below to finish signing in to your administrator dashboard:</p>
    <div style="background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(34, 211, 238, 0.3); border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
      <span style="font-size: 36px; font-weight: 900; font-family: ui-monospace, monospace; letter-spacing: 8px; color: #22d3ee;">${params.code}</span>
      <p style="font-size: 12px; color: #64748b; margin: 10px 0 0 0;">Valid for 10 minutes</p>
    </div>
    <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 24px 0 0 0;">
      Never share this code with anyone. If you did not attempt to sign in, please secure your account immediately.
    </p>
  </div>
</body>
</html>
  `.trim();

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: params.to,
      subject,
      text: textContent,
      html: htmlContent,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown mailer error';
    return { success: false, error: errorMessage };
  }
}

export interface SendArticleDeleteOtpEmailParams {
  to: string;
  displayName: string;
  code: string;
  articleCount: number;
  liveArticleCount: number;
  sampleTitles?: string[];
}

export async function sendArticleDeleteOtpEmail(params: SendArticleDeleteOtpEmailParams): Promise<MailerResult> {
  const transporter = getMailTransporter();
  if (!transporter) {
    return { success: false, error: 'SMTP transporter not configured' };
  }

  const fromAddress = process.env.SMTP_FROM || `"KJCPL Security Desk" <${process.env.SMTP_USER || 'hafezzargar987@gmail.com'}>`;
  const subject = `CRITICAL ACTION: Authorization Code ${params.code} to Delete Live News Article(s)`;

  const titlesListText = params.sampleTitles && params.sampleTitles.length > 0
    ? `\nTarget article(s):\n${params.sampleTitles.map((t) => ` - "${t}"`).join('\n')}`
    : '';

  const textContent = `SECURITY ALERT\n\nHello ${params.displayName},\n\nA request has been submitted to PERMANENTLY DELETE ${params.articleCount} article(s) (${params.liveArticleCount} LIVE on the public website) from the KJCPL Newsroom database.${titlesListText}\n\nYour 6-digit authorization code is:\n\n${params.code}\n\nThis single-use code is valid for 5 minutes.\n\nIf you did NOT initiate this permanent deletion, DO NOT enter this code and immediately alert the technical desk.\n\nKJCPL Security Desk`;

  const titlesListHtml = params.sampleTitles && params.sampleTitles.length > 0
    ? `<div style="background: rgba(15, 23, 42, 0.6); border: 1px solid rgba(244, 63, 94, 0.2); border-radius: 8px; padding: 12px; margin: 16px 0; font-size: 13px; color: #cbd5e1;">
        <span style="color: #fda4af; font-weight: 600;">Target Article(s):</span>
        <ul style="margin: 6px 0 0 0; padding-left: 20px; line-height: 1.5;">
          ${params.sampleTitles.map((t) => `<li style="margin-bottom: 4px;">${t}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const htmlContent = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Live Article Deletion Authorization</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #060a12; padding: 32px 16px; color: #f8fafc; margin: 0;">
  <div style="max-width: 520px; margin: 0 auto; background: #0f172a; border-radius: 16px; border: 1px solid rgba(239, 68, 68, 0.4); padding: 32px; box-shadow: 0 20px 40px rgba(0,0,0,0.6);">
    <div style="display: flex; align-items: center; margin-bottom: 20px;">
      <span style="font-weight: 800; font-size: 18px; color: #f43f5e; letter-spacing: -0.02em;">KJCPL NEWSROOM SECURITY DESK</span>
    </div>
    <div style="background: rgba(225, 29, 72, 0.15); border: 1px solid rgba(225, 29, 72, 0.4); border-radius: 10px; padding: 12px 16px; margin-bottom: 20px;">
      <h3 style="color: #ff4d6d; margin: 0 0 4px 0; font-size: 15px; font-weight: 700;">⚠️ HIGH-CONSEQUENCE IRREVERSIBLE ACTION</h3>
      <p style="color: #fecdd3; font-size: 13px; margin: 0; line-height: 1.4;">
        Permanent deletion of <strong>${params.articleCount}</strong> article(s), including <strong>${params.liveArticleCount} LIVE published article(s)</strong>.
      </p>
    </div>
    <p style="color: #94a3b8; font-size: 14px; margin: 0 0 16px 0; line-height: 1.5;">
      Hello <strong>${params.displayName}</strong>,<br>
      To authorize this permanent deletion from the public website and database, enter this single-use authorization code:
    </p>
    <div style="background: rgba(15, 23, 42, 0.9); border: 2px solid rgba(244, 63, 94, 0.6); border-radius: 12px; padding: 20px; text-align: center; margin: 20px 0;">
      <span style="font-size: 38px; font-weight: 900; font-family: ui-monospace, monospace; letter-spacing: 10px; color: #fb7185;">${params.code}</span>
      <p style="font-size: 12px; color: #f43f5e; margin: 10px 0 0 0; font-weight: 600;">Valid for 5 minutes only &bull; Single-use authorization</p>
    </div>
    ${titlesListHtml}
    <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 24px 0 0 0; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 16px;">
      Never share this code. If you did NOT attempt this deletion, do not share or enter this code. Your articles remain completely secure.
    </p>
  </div>
</body>
</html>
  `.trim();

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: params.to,
      subject,
      text: textContent,
      html: htmlContent,
    });
    return { success: true, messageId: info.messageId };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown mailer error';
    return { success: false, error: errorMessage };
  }
}



