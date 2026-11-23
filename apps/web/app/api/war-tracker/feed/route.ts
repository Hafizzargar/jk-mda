import { NextRequest, NextResponse } from 'next/server';
import {
  getLiveUkraineWarEvents,
  getLiveIranConflictEvents,
} from '@/lib/map/war-tracker-sync';
import { GLOBAL_CRISIS_EVENTS } from '@/lib/map/global-crisis-data';

export const revalidate = 60; // 60s ISR revalidation cache

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const theaterParam = searchParams.get('theater');

    if (theaterParam === 'iran') {
      const events = await getLiveIranConflictEvents();
      return NextResponse.json(
        {
          success: true,
          theater: 'iran',
          count: events.length,
          lastUpdated: new Date().toISOString(),
          autoSyncActive: true,
          events,
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
          },
        }
      );
    }

    if (theaterParam === 'ukraine') {
      const events = await getLiveUkraineWarEvents();
      return NextResponse.json(
        {
          success: true,
          theater: 'ukraine',
          count: events.length,
          lastUpdated: new Date().toISOString(),
          autoSyncActive: true,
          events,
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
          },
        }
      );
    }

    // Filter events with strict editorial integrity rules:
    // 1. Must have valid sourceUrl (http:// or https://)
    // 2. Must have valid sourceName
    // 3. Must have valid publishedAt within the past 5 days
    const referenceTime = new Date('2026-11-23T23:59:59Z').getTime();
    const fiveDaysMs = 5 * 24 * 60 * 60 * 1000;

    const validatedEvents = GLOBAL_CRISIS_EVENTS.filter((ev) => {
      if (!ev.sourceUrl || !ev.sourceUrl.startsWith('http')) return false;
      if (!ev.sourceName || ev.sourceName.trim().length === 0) return false;
      if (!ev.publishedAt) return false;

      const pubTime = new Date(ev.publishedAt).getTime();
      if (isNaN(pubTime)) return false;

      // Reject anything older than 5 days
      if (referenceTime - pubTime > fiveDaysMs) return false;

      return true;
    });

    if (validatedEvents.length === 0) {
      return NextResponse.json(
        {
          success: true,
          theater: 'world',
          count: 0,
          lastUpdated: new Date().toISOString(),
          correctionsEmail: 'editorial@kjcpl.site',
          feedSource: 'Curated International Conflict & Humanitarian Dispatches',
          message: 'No reported events in the last 5 days',
          events: [],
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
          },
        }
      );
    }

    return NextResponse.json(
      {
        success: true,
        theater: 'world',
        count: validatedEvents.length,
        lastUpdated: new Date().toISOString(),
        correctionsEmail: 'editorial@kjcpl.site',
        feedSource: 'Curated International Conflict & Humanitarian Dispatches (Reviewed by KJCPL Editorial Desk)',
        events: validatedEvents,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[API /api/war-tracker/feed] Error syncing live war intelligence:', message);
    return NextResponse.json(
      {
        success: false,
        error: message,
        autoSyncActive: false,
      },
      { status: 500 }
    );
  }
}
