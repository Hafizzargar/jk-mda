import { NextRequest, NextResponse } from 'next/server';
import {
  getLiveUkraineWarEvents,
  getLiveIranConflictEvents,
} from '@/lib/map/war-tracker-sync';

export const revalidate = 60; // 60s ISR revalidation cache

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const theater = searchParams.get('theater') === 'iran' ? 'iran' : 'ukraine';

    if (theater === 'iran') {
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
