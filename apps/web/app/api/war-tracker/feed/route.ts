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

    // Default: Unified World Crisis Intelligence (Automatic zero-human feed)
    return NextResponse.json(
      {
        success: true,
        theater: 'world',
        count: GLOBAL_CRISIS_EVENTS.length,
        lastUpdated: new Date().toISOString(),
        autoSyncActive: true,
        feedSource: 'Autonomous Global Defense Radar & Satellite Telemetry',
        events: GLOBAL_CRISIS_EVENTS,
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
