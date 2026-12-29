import { useEffect, useMemo, useState } from 'react';
import { Lock, Search, Users, Plus, Loader2 } from 'lucide-react';
import type {
  DuplicateMatchInfo,
  QueueEntry,
  RoomMetrics,
  RoomSettings,
  YouTubeSearchResult,
} from '../types/karaoke.ts';
import {
  areSongsSame,
  formatDuration,
  formatSingers,
  getGroupBadgeText,
  getTotalPeople,
} from '../types/karaoke.ts';
import { searchYouTubeKaraoke } from '../lib/api.ts';
import { PartySizePicker } from './PartySizePicker.tsx';

interface SongRequestPanelProps {
  entries: QueueEntry[];
  metrics: RoomMetrics;
  settings: RoomSettings;
  currentGuestId: string;
  defaultPartySize?: number;
  defaultExtraNames?: string;
  askSingerName?: boolean;
  resolveSingerId?: (name: string) => string;
  onSelectSong: (
    video: YouTubeSearchResult,
    partySize: number,
    extraNames: string,
    existingMatch?: DuplicateMatchInfo,
    singerName?: string
  ) => Promise<boolean | void>;
  onHoverDuration?: (seconds: number) => void;
  title?: string;
  compact?: boolean;
  resetSignal?: number;
}

export function SongRequestPanel({
  entries,
  metrics,
  settings,
  currentGuestId,
  defaultPartySize = 1,
  defaultExtraNames = '',
  askSingerName = false,
  resolveSingerId,
  onSelectSong,
  onHoverDuration,
  title = 'Request a karaoke song',
  compact = false,
  resetSignal = 0,
}: SongRequestPanelProps) {
  const [query, setQuery] = useState('');
  const [singerName, setSingerName] = useState('');
  const [partySize, setPartySize] = useState(defaultPartySize);
  const [extraNames, setExtraNames] = useState(defaultExtraNames);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const resetSearchState = () => {
    setQuery('');
    setResults([]);
    setHasSearched(false);
    setError(null);
    setSingerName('');
    setExtraNames('');
    setPartySize(1);
    onHoverDuration?.(0);
  };

  useEffect(() => {
    if (resetSignal > 0 && askSingerName) {
      resetSearchState();
    }
  }, [resetSignal, askSingerName]);

  const effectiveGuestId =
    askSingerName && resolveSingerId && singerName.trim()
      ? resolveSingerId(singerName.trim())
      : currentGuestId;

  const activeEntries = useMemo(
    () => entries.filter((e) => e.status === 'playing' || e.status === 'queued'),
    [entries]
  );

  const findLocalMatch = (video: YouTubeSearchResult): DuplicateMatchInfo | undefined => {
    let cumulative = 0;
    for (const entry of activeEntries) {
      const reason = areSongsSame(entry, {
        videoId: video.videoId,
        songTitle: video.parsedSongTitle,
        artist: video.parsedArtist,
        youtubeTitle: video.title,
      });
      if (reason) {
        const queuePosition =
          entry.status === 'playing'
            ? 0
            : activeEntries
                .filter((e) => e.status === 'queued')
                .findIndex((e) => e.id === entry.id) + 1;
        return {
          entry,
          queuePosition,
          estimatedWaitSeconds: entry.status === 'playing' ? 0 : cumulative,
          matchReason: reason,
        };
      }
      cumulative += entry.durationSeconds;
    }
    return undefined;
  };

  const runSearch = async (searchText: string) => {
    const trimmed = searchText.trim();
    if (!trimmed) return;
    setSearching(true);
    setError(null);
    setHasSearched(true);
    try {
      const found = await searchYouTubeKaraoke(trimmed);
      setResults(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not search YouTube right now.');
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
        <span className="font-mono text-xs text-sky-300 tabular-nums">
          {formatDuration(metrics.remainingSeconds)} left of {settings.partyLimitMinutes}:00
        </span>
      </div>

      {metrics.isQueueFull && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-400/40 bg-rose-500/15 p-4 text-sm text-rose-100">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <div className="space-y-1">
            <p className="font-semibold">
              Queue has reached the {settings.partyLimitMinutes}-minute party limit
            </p>
            <p className="text-xs text-rose-200/90">
              Passed songs and the current queue add up to your party limit. Requests reopen if a queued song is removed, the host raises the limit, or both singers agree to merge into a duo/group (0 extra minutes).
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#b99cd8]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Song title by artist, or paste a YouTube link..."
              className="y2k-input min-h-[46px] w-full rounded-xl pl-10 pr-3.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className={`y2k-btn-primary inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer ${
              compact ? 'px-3.5' : 'px-5'
            }`}
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>Search</span>}
          </button>
        </div>
      </form>

      <div className="space-y-3 border-t border-pink-300/15 pt-3.5">
        {askSingerName && (
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#d6c2ea]">Singer name(s)</span>
            <input
              type="text"
              value={singerName}
              onChange={(e) => {
                setSingerName(e.target.value);
                if (error) setError(null);
              }}
              maxLength={32}
              placeholder="e.g. Maya"
              className="y2k-input min-h-[42px] w-full rounded-xl px-3.5 text-sm"
            />
          </label>
        )}
        <PartySizePicker
          partySize={partySize}
          extraNames={extraNames}
          onPartySizeChange={setPartySize}
          onExtraNamesChange={setExtraNames}
          label="How many singing?"
          compact
        />
      </div>

      {error && (
        <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-100">
          {error}
        </p>
      )}

      {searching && (
        <div className="space-y-2.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="flex h-[76px] items-center gap-3 rounded-xl border border-pink-300/15 bg-[#12052a]/70 p-2.5 animate-pulse"
            >
              <div className="h-14 w-24 shrink-0 rounded-lg bg-white/[0.08]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-3/4 rounded bg-white/[0.08]" />
                <div className="h-3 w-1/3 rounded bg-white/[0.06]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!searching && hasSearched && results.length === 0 && !error && (
        <div className="rounded-xl border border-pink-300/15 bg-[#12052a]/70 px-4 py-8 text-center text-sm text-[#d6c2ea]">
          No YouTube karaoke videos found for that search. Try adding the artist name or pasting a YouTube link.
        </div>
      )}

      {!searching && results.length > 0 && (
        <div
          className="divide-y divide-pink-300/15 border-y border-pink-300/20"
          onMouseLeave={() => onHoverDuration?.(0)}
        >
          {results.map((video) => {
            const match = findLocalMatch(video);
            const alreadyMine = Boolean(
              match?.entry.singers.some((s) => s.guestId === effectiveGuestId)
            );
            const exceedsCap = !match && video.durationSeconds > metrics.remainingSeconds;
            const projected = metrics.trackedSeconds + video.durationSeconds;
            const isBusy = addingId === video.videoId;

            return (
              <div
                key={video.videoId}
                onMouseEnter={() => onHoverDuration?.(match ? 0 : video.durationSeconds)}
                className={`flex gap-3 py-3 transition-colors hover:bg-pink-400/[0.06] ${
                  compact
                    ? 'flex-col'
                    : 'flex-col sm:flex-row sm:items-center sm:px-1'
                }`}
              >
                <div
                  className={
                    compact
                      ? 'flex items-center gap-2.5 min-w-0'
                      : 'contents'
                  }
                >
                  <div
                    className={`relative shrink-0 overflow-hidden rounded-lg border border-pink-300/15 bg-[#12052a] ${
                      compact
                        ? 'h-12 w-20'
                        : 'h-20 w-full sm:h-[60px] sm:w-[106px]'
                    }`}
                  >
                    <img
                      src={video.thumbnail}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 rounded bg-[#12052a]/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white tabular-nums">
                      {video.durationText}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate text-sm font-semibold text-white">
                      {video.parsedSongTitle || video.title}
                    </p>
                  <p className="truncate text-xs text-[#d6c2ea] tabular-nums">
                    {video.parsedArtist ? `${video.parsedArtist} · ` : ''}
                    {video.channel}
                    {' · '}
                    <span className="font-mono text-sky-200">{video.durationText}</span>
                    {!match && !exceedsCap && (
                      <span className="text-[#a88ec9]">
                        {` → ${formatDuration(projected)} total`}
                      </span>
                    )}
                  </p>

                  {match && !alreadyMine && (
                    <p className="text-xs font-medium text-emerald-300">
                      Already picked by {formatSingers(match.entry.singers)} · Merge as{' '}
                      {getGroupBadgeText(getTotalPeople(match.entry.singers) + partySize)} (+0:00)
                    </p>
                  )}
                  {alreadyMine && (
                    <p className="text-xs text-pink-300">Already in your queue</p>
                  )}
                  {exceedsCap && (
                    <p className="text-xs text-rose-300">
                      {metrics.isQueueFull
                        ? 'Queue is full'
                        : `Exceeds remaining ${formatDuration(metrics.remainingSeconds)}`}
                    </p>
                  )}
                  {video.embeddable === false && (
                    <p className="text-xs text-amber-200">
                      Embed disabled by uploader — use Switch video after adding
                    </p>
                  )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(isBusy || alreadyMine || exceedsCap)}
                  onClick={async () => {
                    const trimmedSinger = singerName.trim();
                    if (askSingerName && !trimmedSinger) {
                      setError('Enter the singer name before adding this song.');
                      return;
                    }
                    setError(null);
                    setAddingId(video.videoId);
                    try {
                      const added = await onSelectSong(
                        video,
                        partySize,
                        partySize >= 2 ? extraNames.trim() : '',
                        match,
                        askSingerName ? trimmedSinger : undefined
                      );
                      if (added && askSingerName) {
                        resetSearchState();
                      }
                    } finally {
                      setAddingId(null);
                    }
                  }}
                  className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                    compact ? 'min-h-[38px] w-full' : 'min-h-[40px]'
                  } ${
                    match && !alreadyMine
                      ? 'bg-emerald-400 text-[#0e0522] hover:bg-emerald-300'
                      : 'y2k-btn-primary'
                  }`}
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : match && !alreadyMine ? (
                    <>
                      <Users className="h-3.5 w-3.5" />
                      <span>Merge Duo</span>
                    </>
                  ) : exceedsCap ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Blocked</span>
                    </>
                  ) : alreadyMine ? (
                    <span>In Queue</span>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Song</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
