import { ArrowDown, ArrowUp, Play, Trash2, Users } from 'lucide-react';
import type { DuoInvite, QueueEntry } from '../types/karaoke.ts';
import {
  formatDuration,
  formatSingers,
  getGroupBadgeText,
  getTotalPeople,
} from '../types/karaoke.ts';

interface QueueListProps {
  entries: QueueEntry[];
  duoInvites: DuoInvite[];
  currentGuestId: string;
  isHost: boolean;
  onPlayNow?: (entryId: string) => void;
  onMove?: (entryId: string, direction: 'up' | 'down') => void;
  onRemove: (entryId: string) => void;
  onJoinDuo: (entry: QueueEntry) => void;
  onResolveInvite?: (inviteId: string, accept: boolean) => void;
  showCompleted?: boolean;
  emptyAction?: () => void;
  emptyActionLabel?: string;
}

export function QueueList({
  entries,
  duoInvites,
  currentGuestId,
  isHost,
  onPlayNow,
  onMove,
  onRemove,
  onJoinDuo,
  onResolveInvite,
  showCompleted = false,
  emptyAction,
  emptyActionLabel = 'Request a Song',
}: QueueListProps) {
  const playing = entries.find((e) => e.status === 'playing') ?? null;
  const queued = entries.filter((e) => e.status === 'queued');
  const completed = entries.filter((e) => e.status === 'completed');

  // Running wait time estimate for each queued song
  let waitSeconds = playing ? playing.durationSeconds : 0;
  const queuedWithWait = queued.map((entry, idx) => {
    const startIn = waitSeconds;
    waitSeconds += entry.durationSeconds;
    return { entry, position: idx + 1, startIn };
  });

  if (queuedWithWait.length === 0 && (!showCompleted || completed.length === 0)) {
    return (
      <div className="y2k-card rounded-2xl px-6 py-10 text-center">
        <p className="font-display text-lg font-semibold text-white">The queue is open</p>
        <p className="mt-1.5 text-sm text-[#d6c2ea]">
          {playing
            ? 'No songs lined up after the current track yet.'
            : 'Add the first karaoke song to get the room singing.'}
        </p>
        {emptyAction && (
          <button
            type="button"
            onClick={emptyAction}
            className="y2k-btn-primary mt-4 min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            {emptyActionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {queuedWithWait.length > 0 && (
        <div className="divide-y divide-pink-300/15 border-y border-pink-300/20">
          {queuedWithWait.map(({ entry, position, startIn }, index) => {
            const isMine = entry.singers.some((s) => s.guestId === currentGuestId);
            const totalPeople = getTotalPeople(entry.singers);
            const isGroup = totalPeople >= 2;
            const pendingInvites = duoInvites.filter((inv) => inv.entryId === entry.id);
            const myPendingInvite = pendingInvites.some((inv) => inv.fromGuestId === currentGuestId);

            return (
              <div
                key={entry.id}
                className="flex items-start gap-3.5 py-3.5 transition-colors hover:bg-pink-400/[0.05] sm:items-center sm:px-2"
              >
                <span className="mt-1 w-6 shrink-0 text-right font-mono text-xs font-semibold text-sky-300 tabular-nums sm:mt-0">
                  {String(position).padStart(2, '0')}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <p className="truncate text-sm font-semibold text-white sm:text-[15px]">
                      {entry.songTitle}
                    </p>
                    {entry.artist && (
                      <span className="truncate text-sm text-[#d6c2ea]">{entry.artist}</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#d6c2ea] tabular-nums">
                    <span className={isMine ? 'text-pink-300 font-semibold' : 'text-[#f0e4ff]'}>
                      {formatSingers(entry.singers)}
                    </span>
                    {isGroup && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-emerald-300 font-medium">
                          {entry.wasMerged ? `Merged ${getGroupBadgeText(totalPeople)}` : getGroupBadgeText(totalPeople)}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono text-sky-200">{formatDuration(entry.durationSeconds)}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {!playing && index === 0
                        ? 'up first'
                        : `in ~${Math.max(1, Math.round(startIn / 60))} min`}
                    </span>
                  </p>

                  {pendingInvites.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-pink-200">
                      {pendingInvites.map((inv) => {
                        const canRespond = inv.toGuestIds.includes(currentGuestId);
                        return (
                          <div key={inv.id} className="flex flex-wrap items-center gap-2">
                            <span>
                              {canRespond
                                ? `${inv.fromGuestName} asked to merge with you`
                                : `Waiting for approval on merge from ${inv.fromGuestName}`}
                            </span>
                            {canRespond && onResolveInvite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onResolveInvite(inv.id, true)}
                                  className="font-semibold text-emerald-300 underline-offset-2 hover:underline cursor-pointer"
                                >
                                  Yes, merge
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onResolveInvite(inv.id, false)}
                                  className="text-[#d6c2ea] underline-offset-2 hover:underline cursor-pointer"
                                >
                                  No, keep separate
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {!isHost && !isMine && (
                    <button
                      type="button"
                      disabled={myPendingInvite}
                      onClick={() => onJoinDuo(entry)}
                      className="y2k-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>{myPendingInvite ? 'Requested' : 'Join Duo'}</span>
                    </button>
                  )}

                  {isHost && onPlayNow && (
                    <button
                      type="button"
                      onClick={() => onPlayNow(entry.id)}
                      title="Play now"
                      aria-label={`Play ${entry.songTitle} now`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#d6c2ea] transition-colors hover:bg-pink-500/20 hover:text-pink-200 cursor-pointer"
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  )}

                  {isHost && onMove && (
                    <>
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMove(entry.id, 'up')}
                        title="Move up"
                        aria-label={`Move ${entry.songTitle} up`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#d6c2ea] transition-colors hover:bg-white/[0.1] hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === queuedWithWait.length - 1}
                        onClick={() => onMove(entry.id, 'down')}
                        title="Move down"
                        aria-label={`Move ${entry.songTitle} down`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#d6c2ea] transition-colors hover:bg-white/[0.1] hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}

                  {(isHost || isMine) && (
                    <button
                      type="button"
                      onClick={() => onRemove(entry.id)}
                      title={isMine && !isHost && entry.singers.length > 1 ? 'Leave group' : 'Remove song'}
                      aria-label={isMine && !isHost && entry.singers.length > 1 ? `Leave group on ${entry.songTitle}` : `Remove ${entry.songTitle}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#d6c2ea] transition-colors hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCompleted && completed.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#b99cd8]">Already sung ({completed.length})</p>
          <div className="divide-y divide-pink-300/10 border-t border-pink-300/15">
            {completed
              .slice()
              .reverse()
              .map((entry) => (
                <div key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-sm text-[#a88ec9]">
                  <p className="min-w-0 truncate">
                    <span className="text-[#d6c2ea]">{entry.songTitle}</span>
                    {entry.artist ? ` · ${entry.artist}` : ''}
                    {' · '}
                    <span>{formatSingers(entry.singers)}</span>
                  </p>
                  <span className="shrink-0 font-mono text-xs tabular-nums">
                    {formatDuration(entry.durationSeconds)}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
