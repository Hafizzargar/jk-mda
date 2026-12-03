export interface AutoTakeTimerInput {
  autoApprovalEnabled: boolean;
  intervalMinutes: number;
  lastAutoScanAt?: string | null;
  nextAutoScanAt?: string | null;
  nowMs?: number;
}

/**
 * Resolves the UTC epoch ms for the next scheduled Auto-approve wire scan.
 * Anchors to persisted next_scan_at or (last_scan_at + intervalMinutes).
 */
export function computeNextAutoTakeTargetMs(input: AutoTakeTimerInput): number | null {
  if (!input.autoApprovalEnabled) return null;

  const intervalMs = Math.max(1, Math.round(Number(input.intervalMinutes) || 10)) * 60 * 1000;
  const nowMs = Number.isFinite(input.nowMs) ? Number(input.nowMs) : Date.now();

  const parsedNext = input.nextAutoScanAt ? Date.parse(input.nextAutoScanAt) : NaN;
  const parsedLast = input.lastAutoScanAt ? Date.parse(input.lastAutoScanAt) : NaN;

  if (Number.isFinite(parsedLast) && parsedLast > 0) {
    const computedFromLast = parsedLast + intervalMs;
    if (Number.isFinite(parsedNext) && parsedNext > 0 && Math.abs(parsedNext - computedFromLast) <= intervalMs) {
      return parsedNext;
    }
    return computedFromLast;
  }

  if (Number.isFinite(parsedNext) && parsedNext > 0) {
    return parsedNext;
  }

  return nowMs + intervalMs;
}

export function getRemainingSecondsToNextTake(targetMs: number | null, nowMs: number = Date.now()): number | null {
  if (targetMs === null || !Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

export function formatTakeCountdown(secondsLeft: number): string {
  const safe = Math.max(0, Math.floor(secondsLeft));
  if (safe === 0) return '0m 00s';
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
