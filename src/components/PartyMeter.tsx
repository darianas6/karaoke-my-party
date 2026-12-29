import { Lock, AlertTriangle } from 'lucide-react';
import type { RoomMetrics, RoomSettings } from '../types/karaoke.ts';
import { formatDuration } from '../types/karaoke.ts';

interface PartyMeterProps {
  metrics: RoomMetrics;
  settings: RoomSettings;
  projectedAddSeconds?: number;
  compact?: boolean;
}

export function PartyMeter({
  metrics,
  settings,
  projectedAddSeconds = 0,
  compact = false,
}: PartyMeterProps) {
  const projectedTotal = metrics.trackedSeconds + Math.max(0, projectedAddSeconds);
  const projectedPercent = Math.min(100, (projectedTotal / metrics.limitSeconds) * 100);
  const wouldExceed = projectedAddSeconds > 0 && projectedTotal > metrics.limitSeconds;
  const isNearCap = !metrics.isQueueFull && metrics.percentUsed >= 85;

  const barColor = metrics.isQueueFull || wouldExceed
    ? 'bg-gradient-to-r from-rose-500 to-pink-500'
    : isNearCap
      ? 'bg-gradient-to-r from-pink-500 to-amber-300'
      : 'bg-gradient-to-r from-pink-500 via-fuchsia-400 to-sky-300';

  const statusLabel = metrics.isQueueFull
    ? 'Queue full — new requests blocked'
    : wouldExceed
      ? 'Selected song exceeds remaining time'
      : isNearCap
        ? 'Approaching party limit'
        : `${formatDuration(metrics.remainingSeconds)} remaining`;

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums sm:text-[1.75rem]">
            {formatDuration(metrics.trackedSeconds)}
          </span>
          <span className="font-mono text-sm text-[#d6c2ea] tabular-nums">
            / {formatDuration(metrics.limitSeconds)}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
            metrics.isQueueFull || wouldExceed
              ? 'text-rose-300'
              : isNearCap
                ? 'text-amber-200'
                : 'text-sky-200'
          }`}
        >
          {metrics.isQueueFull && <Lock className="h-3.5 w-3.5 shrink-0" />}
          {!metrics.isQueueFull && (wouldExceed || isNearCap) && (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="tabular-nums">{statusLabel}</span>
        </span>
      </div>

      <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/[0.1] ring-1 ring-pink-300/15">
        {projectedAddSeconds > 0 && (
          <div
            className={`absolute inset-y-0 left-0 rounded-full transition-all duration-200 ${
              wouldExceed ? 'bg-rose-400/45' : 'bg-sky-300/40'
            }`}
            style={{ width: `${projectedPercent}%` }}
          />
        )}
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-all duration-300 shadow-[0_0_12px_rgba(255,46,151,0.5)] ${barColor}`}
          style={{ width: `${metrics.percentUsed}%` }}
        />
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#d6c2ea] tabular-nums">
          <span>
            {`${formatDuration(metrics.playedSeconds)} passed + ${formatDuration(metrics.activeQueueSeconds)} queue`}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {metrics.queuedCount} {metrics.queuedCount === 1 ? 'song' : 'songs'} waiting
          </span>
          {metrics.duoCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">
                {metrics.duoCount} {metrics.duoCount === 1 ? 'group song' : 'group songs'}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
