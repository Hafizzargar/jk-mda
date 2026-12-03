'use client';

import { useState, useEffect, useCallback, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { DISTRICT_GROUPS } from '@/lib/taxonomy-options';
import { Button } from '@/components/Button';

interface SourceItem {
  id: string;
  name: string;
  authority: string;
  feed_url: string;
  source_type: 'rss' | 'official_portal' | 'api' | 'youtube_channel';
  division: string | null;
  district_slug: string | null;
  topics: string[];
  collection_frequency_minutes: number;
  is_active: boolean;
  last_successful_check: string | null;
  last_error: string | null;
  collection_status: 'idle' | 'checking' | 'healthy' | 'error' | 'unreachable';
  attribution_terms: string | null;
  youtube_channel_id: string | null;
  is_owner_approved: boolean;
  created_at: string;
}

interface WireFeedItem {
  id: string;
  name: string;
  url: string;
  region: string;
  category: string;
  priorityTier: 1 | 2 | 3 | 4;
  dailyLimit?: number;
  usedToday?: number;
  status: 'active' | 'disabled';
}

interface FamousPersonItem {
  id: string;
  name: string;
  title: string;
  region: string;
  district: string;
  defaultDateline: string;
  category: string;
  topics: string[];
  searchQuery?: string;
  bio?: string;
  isMonitored?: boolean;
  priority?: 'high' | 'normal';
  trackingMode?: 'auto' | 'manual';
  approvalPolicy?: 'mandatory_review' | 'auto_publish';
  dailyLimit?: number;
  usedToday?: number;
}

interface FacebookChannelItem {
  id: string;
  name: string;
  facebookUrl: string;
  feedUrl: string;
  region: string;
  district: string | null;
  category: string;
  priorityTier: 1 | 2 | 3 | 4;
  dailyLimit: number;
  usedToday?: number;
  status: 'active' | 'disabled';
  blockPromotions: boolean;
  notes?: string;
}

export function SourceManagerWorkspace({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const [activeRegistryTab, setActiveRegistryTab] = useState<'feeds' | 'sources' | 'famous' | 'facebook'>('feeds');
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [wireFeeds, setWireFeeds] = useState<WireFeedItem[]>([]);
  const [famousPersons, setFamousPersons] = useState<FamousPersonItem[]>([]);
  const [fbChannels, setFbChannels] = useState<FacebookChannelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showWireModal, setShowWireModal] = useState(false);
  const [showFamousModal, setShowFamousModal] = useState(false);
  const [showFbModal, setShowFbModal] = useState(false);
  const [editingWireId, setEditingWireId] = useState<string | null>(null);
  const [editingFamousId, setEditingFamousId] = useState<string | null>(null);
  const [editingFbId, setEditingFbId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [wireName, setWireName] = useState('');
  const [wireUrl, setWireUrl] = useState('');
  const [wireRegion, setWireRegion] = useState('Chenab Valley');
  const [wireCategory, setWireCategory] = useState('Local News');
  const [wirePriority, setWirePriority] = useState<1 | 2 | 3 | 4>(1);
  const [wireDailyLimit, setWireDailyLimit] = useState<number>(5);
  const [wireLimitDrafts, setWireLimitDrafts] = useState<Record<string, number>>({});
  const [wireBusyId, setWireBusyId] = useState<string | null>(null);
  const [famousBusyId, setFamousBusyId] = useState<string | null>(null);
  const [fbBusyId, setFbBusyId] = useState<string | null>(null);
  const [fbLimitDrafts, setFbLimitDrafts] = useState<Record<string, number>>({});

  // Facebook Channel modal form state
  const [fbName, setFbName] = useState('');
  const [fbUrl, setFbUrl] = useState('');
  const [fbFeedUrl, setFbFeedUrl] = useState('');
  const [fbRegion, setFbRegion] = useState('Chenab Valley');
  const [fbDistrict, setFbDistrict] = useState('doda');
  const [fbCategory, setFbCategory] = useState('Local News');
  const [fbPriority, setFbPriority] = useState<1 | 2 | 3 | 4>(1);
  const [fbDailyLimit, setFbDailyLimit] = useState<number>(5);
  const [fbBlockPromotions, setFbBlockPromotions] = useState<boolean>(true);
  const [fbNotes, setFbNotes] = useState('');

  // Famous Person modal form state
  const [famousName, setFamousName] = useState('');
  const [famousTitle, setFamousTitle] = useState('');
  const [famousRegion, setFamousRegion] = useState('Chenab Valley');
  const [famousDistrict, setFamousDistrict] = useState('Doda');
  const [famousDateline, setFamousDateline] = useState('DODA —');
  const [famousCategory, setFamousCategory] = useState('Politics');
  const [famousTopics, setFamousTopics] = useState('Healthcare, Public Works, Roads, Electricity, Assembly');
  const [famousSearchQuery, setFamousSearchQuery] = useState('');
  const [famousBio, setFamousBio] = useState('');
  const [famousTrackingMode, setFamousTrackingMode] = useState<'auto' | 'manual'>('auto');
  const [famousApprovalPolicy, setFamousApprovalPolicy] = useState<'mandatory_review' | 'auto_publish'>('mandatory_review');
  const [famousDailyLimit, setFamousDailyLimit] = useState<number>(2);
  const [famousLimitDrafts, setFamousLimitDrafts] = useState<Record<string, number>>({});

  // Form State
  const [formName, setFormName] = useState('');
  const [formAuthority, setFormAuthority] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formType, setFormType] = useState<'rss' | 'official_portal' | 'api' | 'youtube_channel'>('official_portal');
  const [formDistrict, setFormDistrict] = useState('');
  const [formDivision, setFormDivision] = useState('');
  const [formFrequency, setFormFrequency] = useState(60);
  const [formAttribution, setFormAttribution] = useState('');
  const [formYoutubeId, setFormYoutubeId] = useState('');
  const [formOwnerApproved, setFormOwnerApproved] = useState(false);
  const [formTopics, setFormTopics] = useState<string[]>(['administration']);

  const loadSources = useCallback(async () => {
    try {
      setLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push('/login');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role_key')
        .eq('id', sessionData.session.user.id)
        .single();

      if (!profile || ['editor', 'author'].includes(profile.role_key)) {
        router.push('/');
        return;
      }

      const headers = { Authorization: `Bearer ${sessionData.session.access_token}` };
      const [sourcesResponse, wiresResponse, famousResponse, fbResponse] = await Promise.all([
        fetch('/api/newsroom/sources', { headers }),
        fetch('/api/newsroom/youtube/channels', { headers }),
        fetch('/api/newsroom/public-figures', { headers }),
        fetch('/api/newsroom/facebook-channels', { headers }),
      ]);
      const [sourcesResult, wiresResult, famousResult, fbResult] = await Promise.all([
        sourcesResponse.json(),
        wiresResponse.json(),
        famousResponse.json().catch(() => ({ figures: [] })),
        fbResponse.json().catch(() => ({ channels: [] })),
      ]);

      const failures: string[] = [];
      if (!sourcesResponse.ok) {
        failures.push(sourcesResult.error || 'Failed to load source registry.');
      } else {
        setSources(sourcesResult.sources || []);
      }
      if (!wiresResponse.ok) {
        failures.push(wiresResult.error || 'Failed to load newsroom wire feeds.');
      } else {
        const nextWires = (wiresResult.wireFeeds || []) as WireFeedItem[];
        setWireFeeds(nextWires);
        const nextLimits: Record<string, number> = {};
        for (const f of nextWires) {
          nextLimits[f.id] = typeof f.dailyLimit === 'number' ? f.dailyLimit : 5;
        }
        setWireLimitDrafts(nextLimits);
      }
      if (famousResponse.ok && Array.isArray(famousResult.figures)) {
        const nextFigs = famousResult.figures as FamousPersonItem[];
        setFamousPersons(nextFigs);
        const nextFamousLimits: Record<string, number> = {};
        for (const p of nextFigs) {
          nextFamousLimits[p.id] = typeof p.dailyLimit === 'number' ? p.dailyLimit : 2;
        }
        setFamousLimitDrafts(nextFamousLimits);
      }
      if (fbResponse.ok && Array.isArray(fbResult.channels)) {
        const nextFb = fbResult.channels as FacebookChannelItem[];
        setFbChannels(nextFb);
        const nextFbLimits: Record<string, number> = {};
        for (const ch of nextFb) {
          nextFbLimits[ch.id] = typeof ch.dailyLimit === 'number' ? ch.dailyLimit : 5;
        }
        setFbLimitDrafts(nextFbLimits);
      }
      if (failures.length > 0) throw new Error(failures.join(' '));
    } catch (err) {
      console.error(err);
      setMessage({
        text: err instanceof Error ? err.message : 'Network failure loading newsroom sources.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  async function handleToggleSource(source: SourceItem) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const nextActive = !source.is_active;
      const res = await fetch('/api/newsroom/sources', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ id: source.id, is_active: nextActive }),
      });

      if (res.ok) {
        setSources((prev) =>
          prev.map((s) => (s.id === source.id ? { ...s, is_active: nextActive } : s))
        );
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDeleteSource(id: string) {
    if (!confirm('Are you sure you want to remove this source from monitoring?')) return;

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch(`/api/newsroom/sources?id=${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });

      if (res.ok) {
        setSources((prev) => prev.filter((s) => s.id !== id));
        setMessage({ text: 'Source deleted successfully.', type: 'success' });
      } else {
        setMessage({ text: 'Failed to delete source.', type: 'error' });
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleCreateSource(e: FormEvent) {
    e.preventDefault();
    try {
      setSubmitting(true);
      setMessage(null);

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const res = await fetch('/api/newsroom/sources', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          name: formName,
          authority: formAuthority,
          feed_url: formUrl,
          source_type: formType,
          district_slug: formDistrict || null,
          division: formDivision || null,
          topics: formTopics,
          collection_frequency_minutes: formFrequency,
          attribution_terms: formAttribution,
          youtube_channel_id: formYoutubeId,
          is_owner_approved: formOwnerApproved,
        }),
      });

      const result = await res.json();
      if (res.ok) {
        setMessage({ text: 'Source successfully registered and validated!', type: 'success' });
        setShowAddModal(false);
        // Reset form
        setFormName('');
        setFormAuthority('');
        setFormUrl('');
        setFormYoutubeId('');
        await loadSources();
      } else {
        setMessage({ text: result.error || 'Failed to create source.', type: 'error' });
      }
    } catch (err) {
      console.error(err);
      setMessage({ text: 'Network error saving source.', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  function openWireModal(feed?: WireFeedItem) {
    setEditingWireId(feed?.id || null);
    setWireName(feed?.name || '');
    setWireUrl(feed?.url || '');
    setWireRegion(feed?.region || 'Chenab Valley');
    setWireCategory(feed?.category || 'Local News');
    setWirePriority(feed?.priorityTier || 1);
    setWireDailyLimit(typeof feed?.dailyLimit === 'number' ? feed.dailyLimit : 5);
    setShowWireModal(true);
    setMessage(null);
  }

  async function handleSaveWireFeed(e: FormEvent) {
    e.preventDefault();
    try {
      setSubmitting(true);
      setMessage(null);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const editing = editingWireId !== null;
      const res = await fetch('/api/newsroom/youtube/channels', {
        method: editing ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify(editing ? {
          action: 'update_wire',
          wire_id: editingWireId,
          name: wireName,
          url: wireUrl,
          region: wireRegion,
          category: wireCategory,
          priorityTier: wirePriority,
          dailyLimit: wireDailyLimit,
        } : {
          type: 'wire',
          wire_name: wireName,
          wire_url: wireUrl,
          region: wireRegion,
          category: wireCategory,
          priorityTier: wirePriority,
          dailyLimit: wireDailyLimit,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to save wire feed.');

      setShowWireModal(false);
      setMessage({ text: result.message || 'Wire feed saved.', type: 'success' });
      await loadSources();
    } catch (err) {
      console.error(err);
      setMessage({
        text: err instanceof Error ? err.message : 'Network error saving wire feed.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleWireFeed(feed: WireFeedItem) {
    try {
      setWireBusyId(feed.id);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'toggle_wire',
          wire_id: feed.id,
          wire_url: feed.url,
          wire_name: feed.name,
          enabled: feed.status === 'disabled',
        }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to update wire feed status.');

      setWireFeeds((previous) => previous.map((item) =>
        item.id === feed.id ? { ...item, status: feed.status === 'disabled' ? 'active' : 'disabled' } : item
      ));
      setMessage({ text: `${feed.name} is now ${result.status}.`, type: 'success' });
    } catch (err) {
      console.error(err);
      setMessage({
        text: err instanceof Error ? err.message : 'Network error updating wire feed.',
        type: 'error',
      });
    } finally {
      setWireBusyId(null);
    }
  }

  async function handleDeleteWireFeed(feed: WireFeedItem) {
    if (!confirm(`Delete "${feed.name}" from news intake? It will no longer be fetched.`)) return;

    try {
      setWireBusyId(feed.id);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const res = await fetch(
        `/api/newsroom/youtube/channels?wire_id=${encodeURIComponent(feed.id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
        }
      );
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to delete wire feed.');

      setWireFeeds((previous) => previous.filter((item) => item.id !== feed.id));
      setMessage({ text: result.message || 'Wire feed deleted.', type: 'success' });
    } catch (err) {
      console.error(err);
      setMessage({
        text: err instanceof Error ? err.message : 'Network error deleting wire feed.',
        type: 'error',
      });
    } finally {
      setWireBusyId(null);
    }
  }

  async function handleUpdateWireDailyLimit(feed: WireFeedItem, nextValue: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(nextValue) || 0)));
    setWireLimitDrafts((prev) => ({ ...prev, [feed.id]: clamped }));
    if (feed.dailyLimit === clamped) return;

    try {
      setWireBusyId(feed.id);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          action: 'update_wire_limit',
          wire_id: feed.id,
          dailyLimit: clamped,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Failed to update daily limit.');

      setWireFeeds((prev) =>
        prev.map((item) => (item.id === feed.id ? { ...item, dailyLimit: clamped } : item))
      );
      setMessage({ text: `${feed.name} daily quota saved (${clamped}/day).`, type: 'success' });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to save feed daily limit.',
        type: 'error',
      });
    } finally {
      setWireBusyId(null);
    }
  }

  function openFbModal(channel?: FacebookChannelItem) {
    setEditingFbId(channel?.id || null);
    setFbName(channel?.name || '');
    setFbUrl(channel?.facebookUrl || '');
    setFbFeedUrl(channel?.feedUrl || '');
    setFbRegion(channel?.region || 'Chenab Valley');
    setFbDistrict(channel?.district || '');
    setFbCategory(channel?.category || 'Local News');
    setFbPriority(channel?.priorityTier || 1);
    setFbDailyLimit(typeof channel?.dailyLimit === 'number' ? channel.dailyLimit : 5);
    setFbBlockPromotions(channel ? channel.blockPromotions !== false : true);
    setFbNotes(channel?.notes || '');
    setShowFbModal(true);
    setMessage(null);
  }

  async function handleSaveFbChannel(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const method = editingFbId ? 'PATCH' : 'POST';
      const res = await fetch('/api/newsroom/facebook-channels', {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          ...(editingFbId ? { id: editingFbId } : {}),
          name: fbName.trim(),
          facebookUrl: fbUrl.trim(),
          feedUrl: fbFeedUrl.trim(),
          region: fbRegion.trim(),
          district: fbDistrict.trim() || null,
          category: fbCategory.trim(),
          priorityTier: fbPriority,
          dailyLimit: fbDailyLimit,
          blockPromotions: fbBlockPromotions,
          notes: fbNotes.trim(),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not save Facebook channel.');

      setShowFbModal(false);
      setMessage({ text: result.message || 'Facebook channel saved cleanly.', type: 'success' });
      await loadSources();
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to save Facebook channel.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFbChannel(channel: FacebookChannelItem) {
    setFbBusyId(channel.id);
    setMessage(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const nextStatus = channel.status === 'active' ? 'disabled' : 'active';
      const res = await fetch('/api/newsroom/facebook-channels', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          id: channel.id,
          action: 'toggle_status',
          status: nextStatus,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not update channel status.');

      setFbChannels((prev) =>
        prev.map((c) => (c.id === channel.id ? { ...c, status: nextStatus } : c))
      );
      setMessage({
        text: `${channel.name} ${nextStatus === 'active' ? 'enabled' : 'disabled'}.`,
        type: 'success',
      });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to toggle Facebook channel.',
        type: 'error',
      });
    } finally {
      setFbBusyId(null);
    }
  }

  async function handleUpdateFbDailyLimit(channel: FacebookChannelItem, newLimit: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(newLimit) || 0)));
    if (clamped === channel.dailyLimit) return;
    setFbBusyId(channel.id);
    setMessage(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch('/api/newsroom/facebook-channels', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          id: channel.id,
          action: 'update_daily_limit',
          dailyLimit: clamped,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not update daily limit.');

      setFbChannels((prev) =>
        prev.map((c) => (c.id === channel.id ? { ...c, dailyLimit: clamped } : c))
      );
      setMessage({
        text: `${channel.name} daily quota saved (${clamped}/day).`,
        type: 'success',
      });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to update daily limit.',
        type: 'error',
      });
    } finally {
      setFbBusyId(null);
    }
  }

  async function handleDeleteFbChannel(channel: FacebookChannelItem) {
    if (!confirm(`Remove Facebook channel "${channel.name}" from monitoring?`)) return;
    setFbBusyId(channel.id);
    setMessage(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;
      const res = await fetch(`/api/newsroom/facebook-channels?id=${encodeURIComponent(channel.id)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not delete channel.');

      setFbChannels((prev) => prev.filter((c) => c.id !== channel.id));
      setMessage({ text: result.message || `Removed "${channel.name}".`, type: 'success' });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to remove Facebook channel.',
        type: 'error',
      });
    } finally {
      setFbBusyId(null);
    }
  }

  function openFamousModal(person?: FamousPersonItem) {
    setEditingFamousId(person?.id || null);
    setFamousName(person?.name || '');
    setFamousTitle(person?.title || '');
    setFamousRegion(person?.region || 'Chenab Valley');
    setFamousDistrict(person?.district || 'Doda');
    setFamousDateline(person?.defaultDateline || 'DODA —');
    setFamousCategory(person?.category || 'Politics');
    setFamousTopics(person?.topics?.join(', ') || 'Healthcare, Public Works, Roads, Electricity, Assembly');
    setFamousSearchQuery(person?.searchQuery || '');
    setFamousBio(person?.bio || '');
    setFamousTrackingMode(person?.trackingMode || 'auto');
    setFamousApprovalPolicy(person?.approvalPolicy || 'mandatory_review');
    setFamousDailyLimit(typeof person?.dailyLimit === 'number' ? person.dailyLimit : 2);
    setShowFamousModal(true);
    setMessage(null);
  }

  async function persistFamousPersons(nextList: FamousPersonItem[], successText: string) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

    const res = await fetch('/api/newsroom/public-figures', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionData.session.access_token}`,
      },
      body: JSON.stringify({ figures: nextList }),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || 'Failed to save Famous Person registry.');

    setFamousPersons(nextList);
    setMessage({ text: successText, type: 'success' });
  }

  async function handleSaveFamousPerson(e: FormEvent) {
    e.preventDefault();
    if (!famousName.trim() || !famousTitle.trim()) {
      setMessage({ text: 'Name and designation are required.', type: 'error' });
      return;
    }

    try {
      setSubmitting(true);
      setMessage(null);
      const topicsArray = famousTopics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const clampedFamousLimit = Math.max(0, Math.min(20, Math.round(Number(famousDailyLimit) || 0)));
      let nextList: FamousPersonItem[];
      if (editingFamousId) {
        nextList = famousPersons.map((p) =>
          p.id === editingFamousId
            ? {
                ...p,
                name: famousName.trim(),
                title: famousTitle.trim(),
                region: famousRegion,
                district: famousDistrict,
                defaultDateline: famousDateline.trim() || `${famousDistrict.toUpperCase()} —`,
                category: famousCategory,
                topics: topicsArray,
                searchQuery: famousSearchQuery.trim() || undefined,
                bio: famousBio.trim() || undefined,
                trackingMode: famousTrackingMode,
                approvalPolicy: famousApprovalPolicy,
                dailyLimit: clampedFamousLimit,
              }
            : p
        );
      } else {
        const baseId = famousName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || `person-${Date.now()}`;
        const uniqueId = famousPersons.some((p) => p.id === baseId) ? `${baseId}-${Date.now().toString(36)}` : baseId;
        const created: FamousPersonItem = {
          id: uniqueId,
          name: famousName.trim(),
          title: famousTitle.trim(),
          region: famousRegion,
          district: famousDistrict,
          defaultDateline: famousDateline.trim() || `${famousDistrict.toUpperCase()} —`,
          category: famousCategory,
          topics: topicsArray,
          searchQuery: famousSearchQuery.trim() || `"${famousName.trim()}" ${famousDistrict}`,
          bio: famousBio.trim() || undefined,
          isMonitored: true,
          priority: 'high',
          trackingMode: famousTrackingMode,
          approvalPolicy: famousApprovalPolicy,
          dailyLimit: clampedFamousLimit,
        };
        nextList = [created, ...famousPersons];
      }

      await persistFamousPersons(
        nextList,
        editingFamousId ? `Updated ${famousName.trim()} in Famous Person registry.` : `Added ${famousName.trim()} to Famous Person registry.`
      );
      setFamousLimitDrafts((prev) => {
        const nextMap = { ...prev };
        for (const p of nextList) nextMap[p.id] = typeof p.dailyLimit === 'number' ? p.dailyLimit : 2;
        return nextMap;
      });
      setShowFamousModal(false);
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to save famous person.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFamousTracking(person: FamousPersonItem) {
    try {
      setFamousBusyId(person.id);
      const nextMode: 'auto' | 'manual' = person.trackingMode === 'manual' ? 'auto' : 'manual';
      const nextList = famousPersons.map((p) =>
        p.id === person.id ? { ...p, trackingMode: nextMode, isMonitored: nextMode === 'auto' } : p
      );
      await persistFamousPersons(
        nextList,
        `${person.name} tracking switched to ${nextMode === 'auto' ? 'Auto' : 'Manual'}.`
      );
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to update famous person status.',
        type: 'error',
      });
    } finally {
      setFamousBusyId(null);
    }
  }

  async function handleDeleteFamousPerson(person: FamousPersonItem) {
    if (!confirm(`Remove "${person.name}" from the Famous Person list?`)) return;
    try {
      setFamousBusyId(person.id);
      const nextList = famousPersons.filter((p) => p.id !== person.id);
      await persistFamousPersons(nextList, `Removed ${person.name} from Famous Person registry.`);
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to remove famous person.',
        type: 'error',
      });
    } finally {
      setFamousBusyId(null);
    }
  }

  async function handleUpdateFamousDailyLimit(person: FamousPersonItem, nextValue: number) {
    const clamped = Math.max(0, Math.min(20, Math.round(Number(nextValue) || 0)));
    setFamousLimitDrafts((prev) => ({ ...prev, [person.id]: clamped }));
    if (person.dailyLimit === clamped) return;

    try {
      setFamousBusyId(person.id);
      const nextList = famousPersons.map((p) =>
        p.id === person.id ? { ...p, dailyLimit: clamped } : p
      );
      await persistFamousPersons(
        nextList,
        `${person.name} daily quota updated to ${clamped}/day.`
      );
      await loadSources();
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to save famous person daily limit.',
        type: 'error',
      });
    } finally {
      setFamousBusyId(null);
    }
  }

  async function handleAddFamousToWireFeeds(person: FamousPersonItem) {
    try {
      setFamousBusyId(person.id);
      setMessage(null);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const feedUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(person.searchQuery || person.name)}+when:2d&hl=en-IN&gl=IN&ceid=IN:en`;
      const res = await fetch('/api/newsroom/youtube/channels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          type: 'wire',
          wire_name: `${person.name} (Google News)`,
          wire_url: feedUrl,
          region: person.region || 'Jammu & Kashmir',
          category: person.category || 'Local News',
          priorityTier: 1,
          dailyLimit: typeof person.dailyLimit === 'number' ? person.dailyLimit : 2,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Could not add RSS feed for this person.');

      setMessage({ text: `Added "${person.name} (Google News)" to Feeds! Live news will flow into News Latest.`, type: 'success' });
      await loadSources();
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to add RSS feed for famous person.',
        type: 'error',
      });
    } finally {
      setFamousBusyId(null);
    }
  }

  async function handleDraftFamousStory(person: FamousPersonItem) {
    try {
      setFamousBusyId(person.id);
      setMessage(null);
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error('Your session expired. Please sign in again.');

      const res = await fetch('/api/newsroom/public-figures/synthesize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          figureId: person.id,
          autoPublish: false,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || 'Gemini could not synthesize a story.');

      setMessage({
        text: `Drafted story for ${person.name}: "${result.article?.title || 'Queued for Review'}"`,
        type: 'success',
      });
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Failed to draft story with Gemini.',
        type: 'error',
      });
    } finally {
      setFamousBusyId(null);
    }
  }

  return (
    <div className={embedded ? 'w-full py-1' : 'mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8'}>
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🔗</span>
            <h1 className={`font-black text-slate-900 dark:text-white ${embedded ? 'text-lg' : 'text-2xl'}`}>
              {embedded ? 'Source and district registry' : 'Official Government & News Source Registry'}
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage the RSS feeds used for news intake and register sources by district. Registry entries do not automatically generate articles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!embedded && (
            <Button
              href="/articles?view=ai"
              variant="secondary"
              size="md"
              icon="🤖"
            >
              Back to AI Queue
            </Button>
          )}
          {activeRegistryTab === 'feeds' && (
            <Button
              type="button"
              variant="primary"
              size="md"
              icon="+"
              onClick={() => openWireModal()}
            >
              Add Wire Feed
            </Button>
          )}
          {activeRegistryTab === 'sources' && (
            <Button
              type="button"
              variant="primary"
              size="md"
              icon="+"
              onClick={() => setShowAddModal(true)}
            >
              Add Source
            </Button>
          )}
          {activeRegistryTab === 'famous' && (
            <>
              <Button
                href="/newsroom/public-figures"
                variant="secondary"
                size="md"
              >
                Full Speech Desk
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                icon="+"
                onClick={() => openFamousModal()}
              >
                Add Famous Person
              </Button>
            </>
          )}
          {activeRegistryTab === 'facebook' && (
            <Button
              type="button"
              variant="primary"
              size="md"
              icon="+"
              onClick={() => openFbModal()}
            >
              Add Social / FB Channel
            </Button>
          )}
        </div>
      </div>

      {/* 4 Sub-Tabs: 1. Feeds | 2. Source & Authority | 3. Famous Person | 4. FB Channels */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveRegistryTab('feeds')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
            activeRegistryTab === 'feeds'
              ? 'border-cyan-500 bg-cyan-50 text-cyan-900 shadow-2xs dark:bg-cyan-950/60 dark:text-cyan-200'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <span>📡</span>
          <span>1. Feeds</span>
          <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
            {wireFeeds.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveRegistryTab('sources')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
            activeRegistryTab === 'sources'
              ? 'border-emerald-500 bg-emerald-50 text-emerald-900 shadow-2xs dark:bg-emerald-950/60 dark:text-emerald-200'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <span>🏛️</span>
          <span>2. Source &amp; Authority</span>
          <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
            {sources.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveRegistryTab('famous')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
            activeRegistryTab === 'famous'
              ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-2xs dark:bg-amber-950/60 dark:text-amber-200'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <span>🌟</span>
          <span>3. Famous Person</span>
          <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
            {famousPersons.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveRegistryTab('facebook')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
            activeRegistryTab === 'facebook'
              ? 'border-blue-500 bg-blue-50 text-blue-900 shadow-2xs dark:bg-blue-950/60 dark:text-blue-200'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <span>📱</span>
          <span>4. Social Media (FB)</span>
          <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
            {fbChannels.length}
          </span>
        </button>
      </div>

      {/* Message Banner */}
      {message && (
        <div
          className={`mt-4 rounded-xl border p-4 text-xs font-semibold flex items-center justify-between ${
            message.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tab 1: RSS & Wire Feeds */}
      {activeRegistryTab === 'feeds' && (
      <section className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">News intake RSS &amp; wire feeds</h2>
            <p className="mt-1 text-xs text-slate-500">Changes here control which feeds the newsroom collector reads.</p>
          </div>
          <Button type="button" variant="primary" size="sm" onClick={() => openWireModal()}>
            Add Wire Feed
          </Button>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <table className="min-w-[900px] divide-y divide-slate-200 text-left text-xs dark:divide-slate-800 w-full">
            <thead className="bg-slate-50 font-mono text-[11px] font-bold uppercase text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3">Feed</th>
                <th className="px-4 py-3">Daily Limit</th>
                <th className="px-4 py-3">Region &amp; Category</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading news intake feeds...</td></tr>
              ) : wireFeeds.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No wire feeds configured. Add a feed to start monitoring it.</td></tr>
              ) : wireFeeds.map((feed) => {
                const draftLimit = wireLimitDrafts[feed.id] ?? feed.dailyLimit ?? 5;
                const used = feed.usedToday ?? 0;
                const currentLimit = feed.dailyLimit ?? 5;
                return (
                <tr key={feed.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900 dark:text-white">{feed.name}</p>
                    <a href={feed.url} target="_blank" rel="noopener noreferrer" className="mt-1 block max-w-md truncate font-mono text-[10px] text-cyan-600 hover:underline dark:text-cyan-400">
                      {feed.url}
                    </a>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`Daily news limit for ${feed.name}`}
                        value={draftLimit}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          setWireLimitDrafts((prev) => ({ ...prev, [feed.id]: val }));
                        }}
                        onBlur={() => void handleUpdateWireDailyLimit(feed, draftLimit)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleUpdateWireDailyLimit(feed, draftLimit);
                          }
                        }}
                        disabled={wireBusyId === feed.id}
                        className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                      <span className="text-[11px] font-semibold text-slate-500">/ day</span>
                      {draftLimit !== currentLimit && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateWireDailyLimit(feed, draftLimit)}
                          disabled={wireBusyId === feed.id}
                          className="rounded-md bg-cyan-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-cyan-500 cursor-pointer"
                        >
                          Save
                        </button>
                      )}
                    </div>
                    <p className={`mt-1 font-mono text-[10px] font-semibold ${
                      used >= currentLimit && currentLimit > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-400'
                    }`}>
                      {used} / {currentLimit} today
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    <p>{feed.region}</p>
                    <p className="text-[10px] text-slate-500">{feed.category}</p>
                  </td>
                  <td className="px-4 py-3">Tier {feed.priorityTier}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${
                      feed.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}>{feed.status}</span>
                  </td>
                  <td className="space-x-1 px-4 py-3 text-right">
                    <Button type="button" size="sm" variant="secondary" disabled={wireBusyId === feed.id} onClick={() => openWireModal(feed)}>
                      Edit
                    </Button>
                    <Button type="button" size="sm" variant={feed.status === 'active' ? 'amber' : 'secondary'} disabled={wireBusyId === feed.id} onClick={() => void handleToggleWireFeed(feed)}>
                      {wireBusyId === feed.id ? 'Saving...' : feed.status === 'active' ? 'Disable' : 'Enable'}
                    </Button>
                    <Button type="button" size="sm" variant="danger" disabled={wireBusyId === feed.id} onClick={() => void handleDeleteWireFeed(feed)}>
                      Delete
                    </Button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Tab 2: Source & Authority (District Registry) */}
      {activeRegistryTab === 'sources' && (
      <section className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Source &amp; Authority Registry</h2>
            <p className="mt-1 text-xs text-slate-500">Official portals, district administrations, and authorities registered by district.</p>
          </div>
          <Button type="button" variant="primary" size="sm" onClick={() => setShowAddModal(true)}>
            Add Source
          </Button>
        </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <table className="min-w-[900px] divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs w-full">
          <thead className="bg-slate-50 dark:bg-slate-800/60 font-mono text-[11px] font-bold text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3.5">Source &amp; Authority</th>
              <th className="px-4 py-3.5">Type &amp; Region</th>
              <th className="px-4 py-3.5">Topics</th>
              <th className="px-4 py-3.5">Collection Status</th>
              <th className="px-4 py-3.5">Last Checked</th>
              <th className="px-4 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-semibold">
                  Loading source registry...
                </td>
              </tr>
            ) : sources.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No sources registered. Click &quot;Add Source&quot; to begin.
                </td>
              </tr>
            ) : (
              sources.map((src) => (
                <tr key={src.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  {/* Name & URL */}
                  <td className="px-4 py-3.5">
                    <p className="font-extrabold text-slate-900 dark:text-white">{src.name}</p>
                    <p className="text-[11px] text-slate-500">{src.authority}</p>
                    <a
                      href={src.feed_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-cyan-600 hover:underline dark:text-cyan-400 font-mono truncate max-w-xs block"
                    >
                      {src.feed_url}
                    </a>
                  </td>

                  {/* Type & District */}
                  <td className="px-4 py-3.5">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {src.source_type.replace(/_/g, ' ')}
                    </span>
                    <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {src.district_slug ? `📍 ${src.district_slug.toUpperCase()}` : src.division || 'All Regions'}
                    </p>
                    {src.source_type === 'youtube_channel' && (
                      <span className={`inline-block mt-1 text-[10px] font-bold ${src.is_owner_approved ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {src.is_owner_approved ? '✓ Owner Approved' : '⚠️ Pending Approval'}
                      </span>
                    )}
                  </td>

                  {/* Topics */}
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1 max-w-xs">
                      {src.topics.map((t, idx) => (
                        <span
                          key={idx}
                          className="rounded-full bg-slate-100 px-1.5 py-0.2 text-[9px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                        >
                          {t.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  </td>

                  {/* Health status */}
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        src.collection_status === 'healthy'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : src.collection_status === 'error'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      <span>{src.collection_status}</span>
                    </span>
                    {src.last_error && (
                      <p className="mt-1 text-[10px] text-rose-600 truncate max-w-xs">{src.last_error}</p>
                    )}
                  </td>

                  {/* Last Checked */}
                  <td className="px-4 py-3.5 text-slate-500 font-mono text-[11px]">
                    {src.last_successful_check
                      ? new Date(src.last_successful_check).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'Never'}
                  </td>

                  {/* Actions */}
                  <td className="px-4 py-3.5 text-right space-x-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={src.is_active ? 'secondary' : 'amber'}
                      onClick={() => handleToggleSource(src)}
                    >
                      {src.is_active ? 'Active' : 'Disabled'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() => handleDeleteSource(src.id)}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      </section>
      )}

      {/* Tab 3: Famous Person Registry (Mehraj Malik & Monitored Leaders) */}
      {activeRegistryTab === 'famous' && (
      <section className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Famous Person &amp; Public Figures Registry</h2>
            <p className="mt-1 text-xs text-slate-500">Prominent leaders, MLAs, and civic figures tracked for statements, Google News feeds, and Gemini drafting.</p>
          </div>
          <Button type="button" variant="primary" size="sm" onClick={() => openFamousModal()}>
            Add Famous Person
          </Button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <table className="min-w-[900px] divide-y divide-slate-200 text-left text-xs dark:divide-slate-800 w-full">
            <thead className="bg-slate-50 font-mono text-[11px] font-bold uppercase text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3.5">Famous Person &amp; Role</th>
                <th className="px-4 py-3.5">Region &amp; District</th>
                <th className="px-4 py-3.5">Topics &amp; Search Query</th>
                <th className="px-4 py-3.5">Daily Limit</th>
                <th className="px-4 py-3.5">Tracking</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-semibold">
                    Loading famous person registry...
                  </td>
                </tr>
              ) : famousPersons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No famous persons registered yet. Click &quot;Add Famous Person&quot; to add one.
                  </td>
                </tr>
              ) : (
                famousPersons.map((person) => {
                  const hasFeed = wireFeeds.some((feed) =>
                    feed.name.toLowerCase().includes(person.name.toLowerCase()) ||
                    feed.url.toLowerCase().includes(encodeURIComponent(person.name.toLowerCase()).toLowerCase())
                  );
                  const draftPersonLimit = famousLimitDrafts[person.id] ?? person.dailyLimit ?? 2;
                  const currentPersonLimit = person.dailyLimit ?? 2;
                  const usedPersonToday = person.usedToday ?? 0;
                  return (
                    <tr key={person.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3.5">
                        <p className="font-extrabold text-slate-900 dark:text-white">{person.name}</p>
                        <p className="text-[11px] text-slate-500">{person.title}</p>
                        {person.bio && (
                          <p className="mt-1 max-w-xs truncate text-[10px] text-slate-400">{person.bio}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{person.region}</p>
                        <p className="text-[11px] text-cyan-700 dark:text-cyan-400 font-semibold">
                          📍 {person.district} · {person.category}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {(person.topics || []).slice(0, 4).map((topic, idx) => (
                            <span
                              key={idx}
                              className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {topic}
                            </span>
                          ))}
                        </div>
                        {person.searchQuery && (
                          <p className="mt-1 max-w-xs truncate font-mono text-[10px] text-slate-400">
                            Query: {person.searchQuery}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={20}
                            aria-label={`Daily news limit for ${person.name}`}
                            value={draftPersonLimit}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(20, Number(e.target.value) || 0));
                              setFamousLimitDrafts((prev) => ({ ...prev, [person.id]: val }));
                            }}
                            onBlur={() => void handleUpdateFamousDailyLimit(person, draftPersonLimit)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleUpdateFamousDailyLimit(person, draftPersonLimit);
                              }
                            }}
                            disabled={famousBusyId === person.id}
                            className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                          <span className="text-[11px] font-semibold text-slate-500">/ day</span>
                          {draftPersonLimit !== currentPersonLimit && (
                            <button
                              type="button"
                              onClick={() => void handleUpdateFamousDailyLimit(person, draftPersonLimit)}
                              disabled={famousBusyId === person.id}
                              className="rounded-md bg-amber-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-amber-500 cursor-pointer"
                            >
                              Save
                            </button>
                          )}
                        </div>
                        <p className={`mt-1 font-mono text-[10px] font-semibold ${
                          usedPersonToday >= currentPersonLimit && currentPersonLimit > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400'
                        }`}>
                          {usedPersonToday} / {currentPersonLimit} today
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${
                            person.trackingMode === 'manual'
                              ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          }`}
                        >
                          {person.trackingMode === 'manual' ? 'Manual' : 'Auto Active'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                        {!hasFeed ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={famousBusyId === person.id}
                            onClick={() => void handleAddFamousToWireFeeds(person)}
                          >
                            + Add Feed
                          </Button>
                        ) : (
                          <span className="inline-block rounded-md bg-cyan-50 px-2 py-1 text-[10px] font-bold text-cyan-700 border border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800">
                            ✓ In Feeds
                          </span>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          disabled={famousBusyId === person.id}
                          onClick={() => void handleDraftFamousStory(person)}
                        >
                          {famousBusyId === person.id ? 'Drafting...' : 'Draft Story'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={famousBusyId === person.id}
                          onClick={() => openFamousModal(person)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={person.trackingMode === 'manual' ? 'secondary' : 'amber'}
                          disabled={famousBusyId === person.id}
                          onClick={() => void handleToggleFamousTracking(person)}
                        >
                          {person.trackingMode === 'manual' ? 'Enable Auto' : 'Pause'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={famousBusyId === person.id}
                          onClick={() => void handleDeleteFamousPerson(person)}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Tab 4: Regional Facebook News Channels (Doda, Kishtwar, Bhaderwah, Leh, Kargil, Reasi, Udhampur, Remote Areas) */}
      {activeRegistryTab === 'facebook' && (
      <section className="mt-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Regional Facebook News Channels &amp; Daily Wires (No Institute/Shop Promotions)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Covers Doda, Kishtwar, Bhaderwah, Leh, Fast Kargil, Reasi, Udhampur &amp; remote blocks. Strictly blocks shop, coaching institute, and business ads.
            </p>
          </div>
          <Button type="button" variant="primary" size="sm" onClick={() => openFbModal()}>
            + Add FB Channel
          </Button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <table className="min-w-[980px] divide-y divide-slate-200 text-left text-xs dark:divide-slate-800 w-full">
            <thead className="bg-slate-50 font-mono text-[11px] font-bold uppercase text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3">Channel &amp; Facebook / Daily URL</th>
                <th className="px-4 py-3">Region &amp; District</th>
                <th className="px-4 py-3">Daily Limit</th>
                <th className="px-4 py-3">Promo Guard</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading regional Facebook channels...</td></tr>
              ) : fbChannels.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No Facebook channels added yet.</td></tr>
              ) : fbChannels.map((ch) => {
                const draftLimit = fbLimitDrafts[ch.id] ?? ch.dailyLimit ?? 5;
                const used = ch.usedToday ?? 0;
                return (
                  <tr key={ch.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 max-w-sm">
                      <p className="font-bold text-slate-900 dark:text-white">{ch.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-mono">
                        <a
                          href={ch.facebookUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline dark:text-blue-400 truncate max-w-[260px]"
                        >
                          FB: {ch.facebookUrl}
                        </a>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <a
                          href={ch.feedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyan-600 hover:underline dark:text-cyan-400"
                        >
                          Daily Stream ↗
                        </a>
                      </div>
                      {ch.notes && (
                        <p className="mt-1 text-[11px] text-slate-500 line-clamp-1">{ch.notes}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{ch.region}</p>
                      <p className="text-[11px] text-slate-500">
                        {ch.district ? `📍 ${ch.district} · ` : ''}{ch.category} · Tier {ch.priorityTier}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`Daily limit for ${ch.name}`}
                          value={draftLimit}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setFbLimitDrafts((prev) => ({ ...prev, [ch.id]: val }));
                          }}
                          onBlur={() => void handleUpdateFbDailyLimit(ch, draftLimit)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleUpdateFbDailyLimit(ch, draftLimit);
                            }
                          }}
                          disabled={fbBusyId === ch.id}
                          className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                        <span className="text-[11px] font-semibold text-slate-500">/ day</span>
                        {draftLimit !== ch.dailyLimit && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateFbDailyLimit(ch, draftLimit)}
                            disabled={fbBusyId === ch.id}
                            className="rounded-md bg-blue-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-blue-500 cursor-pointer"
                          >
                            Save
                          </button>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        {used} / {ch.dailyLimit} today
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300">
                        {ch.blockPromotions ? 'No Shop/Inst. Ads' : 'Standard'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${
                          ch.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {ch.status === 'active' ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={fbBusyId === ch.id}
                        onClick={() => openFbModal(ch)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={ch.status === 'active' ? 'amber' : 'secondary'}
                        disabled={fbBusyId === ch.id}
                        onClick={() => void handleToggleFbChannel(ch)}
                      >
                        {ch.status === 'active' ? 'Disable' : 'Enable'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={fbBusyId === ch.id}
                        onClick={() => void handleDeleteFbChannel(ch)}
                      >
                        Delete
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Add / Edit Facebook Channel Modal */}
      {showFbModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form onSubmit={handleSaveFbChannel} className="w-full max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 max-h-[90vh] overflow-y-auto text-xs font-semibold">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingFbId ? 'Edit Regional Facebook Channel' : 'Add Regional Facebook Channel'}
              </h2>
              <button type="button" onClick={() => setShowFbModal(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white">✕</button>
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">Channel / Page Name</label>
              <input
                required
                placeholder="e.g. Fast Kargil Daily Updates (FB)"
                value={fbName}
                onChange={(e) => setFbName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">Facebook Page URL</label>
              <input
                required
                type="url"
                placeholder="https://www.facebook.com/TheChenabTimes"
                value={fbUrl}
                onChange={(e) => setFbUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">
                Daily News RSS / Feed URL (Optional — auto-built from region if empty)
              </label>
              <input
                type="url"
                placeholder="Leave blank to auto-monitor this channel & region daily"
                value={fbFeedUrl}
                onChange={(e) => setFbFeedUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Region</label>
                <input
                  required
                  placeholder="Chenab Valley / Kargil & Ladakh"
                  value={fbRegion}
                  onChange={(e) => setFbRegion(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">District (Optional)</label>
                <input
                  placeholder="doda / kishtwar / kargil / reasi"
                  value={fbDistrict}
                  onChange={(e) => setFbDistrict(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Daily Limit</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={fbDailyLimit}
                  onChange={(e) => setFbDailyLimit(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Category</label>
                <input
                  required
                  value={fbCategory}
                  onChange={(e) => setFbCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Priority Tier</label>
                <select
                  value={fbPriority}
                  onChange={(e) => setFbPriority(Number(e.target.value) as 1 | 2 | 3 | 4)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value={1}>Tier 1 — Regional / Remote Focus</option>
                  <option value={2}>Tier 2 — National</option>
                  <option value={3}>Tier 3 — Strategic</option>
                  <option value={4}>Tier 4 — Global</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">Coverage Notes (optional)</label>
              <input
                placeholder="e.g. Covers Reasi, Katra & Mahore local issues"
                value={fbNotes}
                onChange={(e) => setFbNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60 cursor-pointer">
              <input
                type="checkbox"
                checked={fbBlockPromotions}
                onChange={(e) => setFbBlockPromotions(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span className="text-slate-700 dark:text-slate-200">
                Strictly block institute, shop, store, showroom &amp; business promotions
              </span>
            </label>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Button type="button" variant="secondary" size="md" onClick={() => setShowFbModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" disabled={submitting} isLoading={submitting}>
                {submitting ? 'Saving...' : editingFbId ? 'Save Changes' : 'Add FB Channel'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Add Source Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Add Official or News Source
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSource} className="mt-4 space-y-4 text-xs font-semibold">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">Source Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. District Doda Administration"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">Authority / Department</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. District Magistrate Doda / J&K Police"
                  value={formAuthority}
                  onChange={(e) => setFormAuthority(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Source Type</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as 'rss' | 'official_portal' | 'api' | 'youtube_channel')}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="official_portal">Official Government Portal</option>
                    <option value="rss">RSS Feed</option>
                    <option value="api">API Endpoint</option>
                    <option value="youtube_channel">YouTube Channel</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Applicable District</label>
                  <select
                    value={formDistrict}
                    onChange={(e) => {
                      const dist = e.target.value;
                      setFormDistrict(dist);
                      if (dist === 'doda' || dist === 'kishtwar' || dist === 'ramban') {
                        setFormDivision('Chenab Valley');
                      } else if (dist === 'rajouri' || dist === 'poonch') {
                        setFormDivision('Pir Panjal');
                      } else if (dist === 'leh' || dist === 'kargil') {
                        setFormDivision('Leh & Ladakh');
                      } else {
                        setFormDivision('National');
                      }
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">State / National / All</option>
                    {DISTRICT_GROUPS.map((grp) => (
                      <optgroup key={grp.region} label={grp.region}>
                        {grp.districts.map((d) => (
                          <option key={d.slug} value={d.slug}>
                            {d.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">
                    Check Frequency (mins)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={formFrequency}
                    onChange={(e) => setFormFrequency(Number(e.target.value) || 60)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">
                    Attribution Terms
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Official Government Notice"
                    value={formAttribution}
                    onChange={(e) => setFormAttribution(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">
                  Primary Topics (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. road_closures, accidents, weather_disaster"
                  value={formTopics.join(', ')}
                  onChange={(e) =>
                    setFormTopics(
                      e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                    )
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">
                  Feed / Portal URL (Strict SSRF Checked)
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://doda.gov.in/ or https://pib.gov.in/..."
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {formType === 'youtube_channel' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20 space-y-2">
                  <div>
                    <label className="block text-amber-900 dark:text-amber-200 mb-1 font-bold">
                      YouTube Channel ID
                    </label>
                    <input
                      type="text"
                      placeholder="UC..."
                      value={formYoutubeId}
                      onChange={(e) => setFormYoutubeId(e.target.value)}
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono text-xs dark:bg-slate-900 dark:border-amber-800"
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formOwnerApproved}
                      onChange={(e) => setFormOwnerApproved(e.target.checked)}
                      className="rounded text-amber-600"
                    />
                    <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                      I confirm this channel is explicitly owner-approved for KJCPL monitoring.
                    </span>
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setShowAddModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={submitting}
                  isLoading={submitting}
                >
                  {submitting ? 'Validating URL...' : 'Register Source'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Wire Feed Modal */}
      {showWireModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form onSubmit={handleSaveWireFeed} className="w-full max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 text-xs font-semibold">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingWireId ? 'Edit news intake feed' : 'Add news intake feed'}
              </h2>
              <button type="button" onClick={() => setShowWireModal(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white">✕</button>
            </div>
            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">Feed Name</label>
              <input required maxLength={200} value={wireName} onChange={(event) => setWireName(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            </div>
            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">RSS Feed URL</label>
              <input required type="url" value={wireUrl} onChange={(event) => setWireUrl(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Region</label>
                <input required maxLength={100} value={wireRegion} onChange={(event) => setWireRegion(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Category</label>
                <input required maxLength={100} value={wireCategory} onChange={(event) => setWireCategory(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Priority</label>
                <select value={wirePriority} onChange={(event) => setWirePriority(Number(event.target.value) as 1 | 2 | 3 | 4)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value={1}>Tier 1 — Regional</option>
                  <option value={2}>Tier 2 — National</option>
                  <option value={3}>Tier 3 — Strategic</option>
                  <option value={4}>Tier 4 — International</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">News / Day Limit</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={wireDailyLimit}
                  onChange={(event) => setWireDailyLimit(Math.max(0, Math.min(100, Number(event.target.value) || 0)))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Button type="button" variant="secondary" size="md" onClick={() => setShowWireModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" disabled={submitting} isLoading={submitting}>
                {submitting ? 'Saving...' : editingWireId ? 'Save Feed' : 'Add Feed'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Famous Person Modal */}
      {showFamousModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form onSubmit={handleSaveFamousPerson} className="w-full max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 max-h-[90vh] overflow-y-auto text-xs font-semibold">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingFamousId ? 'Edit Famous Person' : 'Add Famous Person'}
              </h2>
              <button type="button" onClick={() => setShowFamousModal(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-white">✕</button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Full Name</label>
                <input
                  required
                  placeholder="e.g. Mehraj Malik"
                  value={famousName}
                  onChange={(e) => setFamousName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Designation / Role</label>
                <input
                  required
                  placeholder="e.g. MLA Doda"
                  value={famousTitle}
                  onChange={(e) => setFamousTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Region</label>
                <input
                  required
                  value={famousRegion}
                  onChange={(e) => setFamousRegion(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">District</label>
                <input
                  required
                  value={famousDistrict}
                  onChange={(e) => setFamousDistrict(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Default Dateline</label>
                <input
                  required
                  placeholder="DODA —"
                  value={famousDateline}
                  onChange={(e) => setFamousDateline(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Category</label>
                <input
                  required
                  value={famousCategory}
                  onChange={(e) => setFamousCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Monitoring Mode</label>
                <select
                  value={famousTrackingMode}
                  onChange={(e) => setFamousTrackingMode(e.target.value as 'auto' | 'manual')}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="auto">Auto Active</option>
                  <option value="manual">Manual Only</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-700 dark:text-slate-300">Daily Limit (1–2 / Day)</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={famousDailyLimit}
                  onChange={(e) => setFamousDailyLimit(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">Key Topics (comma-separated)</label>
              <input
                value={famousTopics}
                onChange={(e) => setFamousTopics(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">News Search Query</label>
              <input
                placeholder="e.g. Mehraj Malik Doda statement OR speech OR assembly"
                value={famousSearchQuery}
                onChange={(e) => setFamousSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-700 dark:text-slate-300">Brief Profile / Bio (optional)</label>
              <textarea
                rows={2}
                value={famousBio}
                onChange={(e) => setFamousBio(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Button type="button" variant="secondary" size="md" onClick={() => setShowFamousModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" disabled={submitting} isLoading={submitting}>
                {submitting ? 'Saving...' : editingFamousId ? 'Save Changes' : 'Add Famous Person'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
