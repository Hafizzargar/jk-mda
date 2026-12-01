import { createClient } from '@supabase/supabase-js';
import { processDueAiDrafts } from '../lib/newsroom/news-intel';
import { processNewsLatestAutoApproval } from '../lib/newsroom/auto-news-latest';
import { refreshRawNewsFeedCache } from '../lib/newsroom/raw-feed-cache';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY are required for News Latest auto-approval.');
}
if (!process.env.SMTP_USER?.trim() || !process.env.SMTP_PASS?.trim()) {
  throw new Error('SMTP_USER and SMTP_PASS are required before the direct auto-approval worker can run.');
}

process.env.NEXT_PUBLIC_SUPABASE_URL = supabaseUrl;
const service = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

const { data: administrators, error: administratorsError } = await service
  .from('profiles')
  .select('email, role_key, role')
  .eq('status', 'active')
  .in('role_key', ['owner', 'superadmin']);
if (administratorsError) {
  throw new Error(`Could not resolve owner/superadmin email: ${administratorsError.message}`);
}
if (!(administrators || []).some((profile) => typeof profile.email === 'string' && profile.email.includes('@'))) {
  throw new Error('No active owner or superadmin email is configured for approval alerts.');
}

const { data: settingsRow, error: settingsError } = await service
  .from('site_settings')
  .select('value')
  .eq('key', 'newsroom_auto_pilot')
  .maybeSingle();
if (settingsError) {
  throw new Error(`Could not read News Latest worker settings: ${settingsError.message}`);
}

const settings = settingsRow?.value || {};
const now = Date.now();
const intervalMinutes = Math.max(1, Number(settings.interval_minutes) || 60);
const lastRefresh = settings.last_news_latest_refresh_at
  ? Date.parse(settings.last_news_latest_refresh_at)
  : NaN;
const shouldRefresh = settings.auto_pilot_enabled !== false &&
  (!Number.isFinite(lastRefresh) || now - lastRefresh >= intervalMinutes * 60 * 1000);

if (shouldRefresh) {
  const refreshed = await refreshRawNewsFeedCache(service);
  const finishedAt = new Date().toISOString();
  const { error: saveError } = await service.from('site_settings').upsert({
    key: 'newsroom_auto_pilot',
    value: {
      ...settings,
      last_news_latest_refresh_at: finishedAt,
      last_scan_at: finishedAt,
      next_scan_at: new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString(),
    },
    updated_at: finishedAt,
  }, { onConflict: 'key' });
  if (saveError) {
    throw new Error(`Could not save News Latest refresh schedule: ${saveError.message}`);
  }
  console.info(`Refreshed News Latest with ${refreshed.items.length} stories.`);
}

const autoApproval = await processNewsLatestAutoApproval(service, 1);
const dueDrafts = await processDueAiDrafts(service);
console.info(JSON.stringify({ autoApproval, dueDrafts }, null, 2));

if (autoApproval.failed > 0 || autoApproval.emailFailures > 0 || dueDrafts.errors.length > 0) {
  process.exitCode = 1;
}
