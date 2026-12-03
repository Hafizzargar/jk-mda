import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextAutoTakeTargetMs,
  formatTakeCountdown,
  getRemainingSecondsToNextTake,
} from '../lib/newsroom/auto-approve-timer.ts';

test('auto-take timer returns null when autoApprovalEnabled is false', () => {
  const target = computeNextAutoTakeTargetMs({
    autoApprovalEnabled: false,
    intervalMinutes: 30,
    lastAutoScanAt: '2026-12-03T07:00:00.000Z',
    nowMs: Date.parse('2026-12-03T07:10:00.000Z'),
  });
  assert.equal(target, null);
  assert.equal(getRemainingSecondsToNextTake(target), null);
});

test('auto-take timer counts down cleanly from lastAutoScanAt + intervalMinutes', () => {
  const nowMs = Date.parse('2026-12-03T07:12:30.000Z');
  const target = computeNextAutoTakeTargetMs({
    autoApprovalEnabled: true,
    intervalMinutes: 30,
    lastAutoScanAt: '2026-12-03T07:00:00.000Z',
    nowMs,
  });

  const remaining = getRemainingSecondsToNextTake(target, nowMs);
  assert.equal(remaining, 17 * 60 + 30);
  assert.equal(formatTakeCountdown(remaining!), '17m 30s');
});

test('auto-take timer formats hours cleanly and clamps overdue timestamps to 0', () => {
  const nowMs = Date.parse('2026-12-03T09:00:00.000Z');
  const targetFuture = Date.parse('2026-12-03T10:15:05.000Z');
  const remFuture = getRemainingSecondsToNextTake(targetFuture, nowMs)!;
  assert.equal(formatTakeCountdown(remFuture), '1h 15m 05s');

  const targetPast = Date.parse('2026-12-03T08:50:00.000Z');
  const remPast = getRemainingSecondsToNextTake(targetPast, nowMs)!;
  assert.equal(remPast, 0);
  assert.equal(formatTakeCountdown(remPast), '0m 00s');
});
