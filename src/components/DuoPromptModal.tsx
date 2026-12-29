import { useState } from 'react';
import { Users, X } from 'lucide-react';
import type { DuplicateMatchInfo, RoomMetrics } from '../types/karaoke.ts';
import {
  formatDuration,
  formatSingers,
  getGroupLabel,
  getTotalPeople,
} from '../types/karaoke.ts';

interface DuoPromptModalProps {
  duplicate: DuplicateMatchInfo;
  metrics: RoomMetrics;
  requestedDurationSeconds?: number;
  joiningPartySize?: number;
  onMerge: () => Promise<void>;
  onForceSeparate?: () => Promise<void>;
  onClose: () => void;
}

export function DuoPromptModal({
  duplicate,
  metrics,
  requestedDurationSeconds,
  joiningPartySize = 1,
  onMerge,
  onForceSeparate,
  onClose,
}: DuoPromptModalProps) {
  const [submitting, setSubmitting] = useState<'merge' | 'separate' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const combinedCount = getTotalPeople(duplicate.entry.singers) + Math.max(1, joiningPartySize);
  const combinedLabel = getGroupLabel(combinedCount);

  const extraSeconds = requestedDurationSeconds ?? duplicate.entry.durationSeconds;
  const canRequestSeparate =
    Boolean(onForceSeparate) &&
    !metrics.isQueueFull &&
    metrics.trackedSeconds + extraSeconds <= metrics.limitSeconds;

  const waitText =
    duplicate.queuePosition === 0
      ? 'Currently playing on stage'
      : `#${duplicate.queuePosition} in queue · ~${Math.max(1, Math.round(duplicate.estimatedWaitSeconds / 60))} min wait`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#090216]/80 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duo-modal-title"
    >
      <div className="y2k-card w-full max-w-md rounded-2xl p-6 shadow-2xl animate-fade-in">
        <div className="flex items-start justify-between gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/20 text-emerald-300">
            <Users className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-purple-200/80 hover:bg-pink-400/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 id="duo-modal-title" className="mt-4 font-display text-2xl font-bold text-[#fff6fb] y2k-glow-text">
          Ask to merge into a {combinedLabel.toLowerCase()} ({combinedCount})?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-purple-200/85">
          <span className="font-semibold text-[#fff6fb]">{formatSingers(duplicate.entry.singers)}</span>{' '}
          already requested this song. Both sides must say yes before merging — if they accept, it adds{' '}
          <span className="font-mono font-semibold text-emerald-300">0:00</span> extra minutes to the queue.
        </p>

        <div className="mt-5 flex items-center gap-3 rounded-xl border border-pink-300/20 bg-[#12052a]/75 p-3">
          <img
            src={duplicate.entry.thumbnail}
            alt={duplicate.entry.songTitle}
            referrerPolicy="no-referrer"
            className="h-14 w-24 shrink-0 rounded-lg border border-pink-300/20 object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[#fff6fb]">{duplicate.entry.songTitle}</p>
            <p className="truncate text-xs text-purple-200/80">
              {duplicate.entry.artist ? `${duplicate.entry.artist} · ` : ''}
              <span className="font-mono tabular-nums text-sky-300">{formatDuration(duplicate.entry.durationSeconds)}</span>
            </p>
            <p className="mt-0.5 text-xs font-medium text-sky-300 tabular-nums">{waitText}</p>
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={async () => {
              setError(null);
              setSubmitting('merge');
              try {
                await onMerge();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Could not send merge request.');
              } finally {
                setSubmitting(null);
              }
            }}
            className="y2k-btn-primary min-h-[44px] w-full rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
          >
            {submitting === 'merge' ? 'Sending request...' : `Yes, ask to merge as ${combinedLabel}`}
          </button>

          {canRequestSeparate && onForceSeparate && (
            <button
              type="button"
              disabled={submitting !== null}
              onClick={async () => {
                setError(null);
                setSubmitting('separate');
                try {
                  await onForceSeparate();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not add song separately.');
                } finally {
                  setSubmitting(null);
                }
              }}
              className="y2k-btn-secondary min-h-[42px] w-full rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting === 'separate'
                ? 'Adding...'
                : `No, keep separate (+${formatDuration(extraSeconds)})`}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] w-full rounded-xl px-4 py-1.5 text-xs font-medium text-purple-200/80 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
