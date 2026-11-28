export const runtime = 'edge';

import { NextRequest, NextResponse } from 'next/server';
import {
  getLiveUkraineWarEvents,
  getLiveIranConflictEvents,
  getLiveWorldCrisisEvents,
} from '@/lib/map/war-tracker-sync';
import { GLOBAL_CRISIS_EVENTS } from '@/lib/map/global-crisis-data';

export const revalidate = 60; // 60 seconds auto-fetch cycle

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

    // 2-Hour Autonomous Global Conflict Intelligence Fetcher & Geocoder
    const events = await getLiveWorldCrisisEvents();

    return NextResponse.json(
      {
        success: true,
        theater: 'world',
        count: events.length,
        lastUpdated: new Date().toISOString(),
        autoSyncInterval: '2 hours',
        autoSyncActive: true,
        feedSource: 'Curated International Conflict & Humanitarian Dispatches (Reviewed by KJCPL Editorial Desk)',
        events,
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
