import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RefreshCw, SkipForward, Search, ExternalLink } from 'lucide-react';
import type { PartyTheme, QueueEntry, YouTubeSearchResult } from '../types/karaoke.ts';
import {
  formatDuration,
  formatSingers,
  getGroupBadgeText,
  getTotalPeople,
} from '../types/karaoke.ts';
import { searchYouTubeKaraoke } from '../lib/api.ts';
import {
  CUSTOM_FRAME_WINDOW_CLASS,
  THEME_OPTIONS,
  getSafeFrameUrl,
  getThemeConfig,
} from '../lib/themes.ts';
import { getMergedCallout } from '../lib/puns.ts';
import { UpNextPresenter } from './UpNextPresenter.tsx';

interface StagePlayerProps {
  currentEntry: QueueEntry | null;
  nextEntry: QueueEntry | null;
  partyTheme?: PartyTheme;
  customFrameUrl?: string;
  autoAdvance: boolean;
  onAdvance: () => void;
  onSwapVideo: (entryId: string, video: YouTubeSearchResult) => Promise<void>;
  onOpenAddSong: () => void;
  onOpenShare: () => void;
  onThemeChange?: (theme: PartyTheme) => void;
  onStartParty?: () => void;
  partyStarted?: boolean;
  queuedCount?: number;
  savingTheme?: boolean;
  roomCode: string;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          events?: {
            onStateChange?: (event: { data: number }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => {
        destroy: () => void;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function StagePlayer({
  currentEntry,
  nextEntry,
  partyTheme = 'classic',
  customFrameUrl,
  autoAdvance,
  onAdvance,
  onSwapVideo,
  onOpenAddSong,
  onOpenShare,
  onThemeChange,
  onStartParty,
  partyStarted = false,
  queuedCount = 0,
  savingTheme = false,
  roomCode,
}: StagePlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerRef = useRef<{ destroy: () => void } | null>(null);
  const autoAdvanceRef = useRef(autoAdvance);
  const onAdvanceRef = useRef(onAdvance);
  const lastPresentedIdRef = useRef<string | null>(null);
  autoAdvanceRef.current = autoAdvance;
  onAdvanceRef.current = onAdvance;

  const [embedError, setEmbedError] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [alternates, setAlternates] = useState<YouTubeSearchResult[]>([]);
  const [swapError, setSwapError] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [customFrameFailed, setCustomFrameFailed] = useState(false);

  const videoId = currentEntry?.videoId ?? null;
  const themeConfig = getThemeConfig(partyTheme);
  const validatedCustomFrame = getSafeFrameUrl(customFrameUrl);
  const usingCustomFrame = Boolean(validatedCustomFrame && !customFrameFailed);
  const activeFrameSrc = usingCustomFrame ? validatedCustomFrame : themeConfig.frameImage;
  const windowInsetClass = usingCustomFrame
    ? CUSTOM_FRAME_WINDOW_CLASS
    : themeConfig.windowInsetClass;
  const activeFrameImgClass = usingCustomFrame
    ? 'object-cover object-center'
    : themeConfig.frameImageClass;
  const isOverlayFrame = !usingCustomFrame && Boolean(themeConfig.frameOverlay);

  useEffect(() => {
    setCustomFrameFailed(false);
  }, [customFrameUrl]);

  // Trigger the themed "Up next" pun presenter whenever a new song takes the stage
  useEffect(() => {
    setEmbedError(false);
    setSwapOpen(false);
    setAlternates([]);
    setSwapError(null);

    if (!currentEntry?.id) {
      lastPresentedIdRef.current = null;
      setShowIntro(false);
      return;
    }

    if (lastPresentedIdRef.current !== currentEntry.id) {
      lastPresentedIdRef.current = currentEntry.id;
      setShowIntro(true);
    }
  }, [currentEntry?.id]);

  // Also reset embed error when swapping the video URL on the same song
  useEffect(() => {
    setEmbedError(false);
    setSwapOpen(false);
    setAlternates([]);
    setSwapError(null);
  }, [videoId]);

  const handleStartNow = useCallback(() => {
    setShowIntro(false);
  }, []);

  // Attach YouTube IFrame API non-destructively to our real <iframe> element
  // for end-of-song auto-advance and embed error detection (101/150/153).
  useEffect(() => {
    if (!videoId || showIntro || !iframeRef.current) {
      playerRef.current?.destroy();
      playerRef.current = null;
      return;
    }

    let cancelled = false;

    const attachApi = () => {
      if (cancelled || !iframeRef.current || !window.YT?.Player) return;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore teardown issues
      }
      try {
        playerRef.current = new window.YT.Player(iframeRef.current, {
          events: {
            onStateChange: (event) => {
              if (event.data === 0 && autoAdvanceRef.current) {
                onAdvanceRef.current();
              }
            },
            onError: () => {
              if (!cancelled) {
                setEmbedError(true);
              }
            },
          },
        });
      } catch {
        // Direct iframe still works even if JS API fails to attach
      }
    };

    if (window.YT?.Player) {
      attachApi();
    } else {
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        attachApi();
      };
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore teardown issues
      }
      playerRef.current = null;
    };
  }, [videoId, showIntro]);

  const loadAlternates = async () => {
    if (!currentEntry) return;
    setSwapOpen(true);
    setSwapping(true);
    setSwapError(null);
    try {
      const q = `${currentEntry.songTitle} ${currentEntry.artist} karaoke`.trim();
      const results = await searchYouTubeKaraoke(q);
      setAlternates(
        results
          .filter((r) => r.videoId !== currentEntry.videoId && r.embeddable !== false)
          .slice(0, 6)
      );
    } catch (err) {
      setSwapError(err instanceof Error ? err.message : 'Could not load alternate videos.');
    } finally {
      setSwapping(false);
    }
  };

  if (!currentEntry) {
    const hasQueued = queuedCount > 0 && Boolean(nextEntry);
    return (
      <div className="space-y-4">
        <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-pink-300/30 bg-[#14052e] shadow-[0_14px_40px_rgba(9,2,24,0.65)]">
          {activeFrameSrc && (
            <img
              src={activeFrameSrc}
              alt={`${themeConfig.label} decorative stage frame`}
              referrerPolicy="no-referrer"
              onError={() => {
                if (usingCustomFrame) setCustomFrameFailed(true);
              }}
              className={`pointer-events-none absolute inset-0 h-full w-full ${isOverlayFrame ? 'z-20' : 'z-0'} ${activeFrameImgClass}`}
            />
          )}

          <div className={`absolute z-10 overflow-hidden shadow-2xl ${activeFrameSrc && !isOverlayFrame ? 'ring-1 ring-pink-200/30' : ''} ${windowInsetClass}`}>
            <img
              src="/assets/aistudio/image_824d2ae5.png"
              alt="Glowing purple musical notes across a dark starry stage"
              className="h-full w-full object-cover"
            />
            <img
              src="/assets/aistudio/image_fb5d871e.png"
              alt=""
              aria-hidden="true"
              className="animate-star-float pointer-events-none absolute right-4 top-4 h-10 w-10 object-contain drop-shadow-[0_0_12px_rgba(255,216,107,0.6)] sm:h-12 sm:w-12"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#12042b]/90 via-[#19073b]/55 to-[#12042b]/40" />
            <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center sm:px-6">
              <p className={`font-mono text-xs font-semibold tracking-[0.18em] sm:text-sm ${themeConfig.accentTextClass}`}>
                ROOM {roomCode} · {themeConfig.label.toUpperCase()} THEME
              </p>
              <h2 className="mt-2 font-display text-xl font-semibold text-white y2k-glow-text sm:text-3xl">
                {hasQueued
                  ? `${queuedCount} ${queuedCount === 1 ? 'song' : 'songs'} ready in the queue`
                  : 'Waiting for the queue to fill up'}
              </h2>
              <p className="mt-2 max-w-md text-xs text-[#e8d9f8] sm:text-sm">
                {hasQueued && nextEntry ? (
                  <>
                    Up first: <span className="font-semibold text-white">{nextEntry.songTitle}</span>
                    {' · '}
                    {formatSingers(nextEntry.singers)}. Pick your party theme below and hit Start whenever you&apos;re ready.
                  </>
                ) : (
                  'Pick your party theme below and share the room code. Added songs will wait in the queue until you hit Start.'
                )}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {hasQueued && onStartParty ? (
                  <button
                    type="button"
                    onClick={onStartParty}
                    className="y2k-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold whitespace-nowrap cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Start Party</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAddSong}
                    className="y2k-btn-primary min-h-[40px] rounded-xl px-5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer sm:text-sm"
                  >
                    Add First Song
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenShare}
                  className="y2k-btn-secondary min-h-[40px] rounded-xl px-5 py-2 text-xs font-semibold whitespace-nowrap backdrop-blur-sm cursor-pointer sm:text-sm"
                >
                  Show Join QR Code
                </button>
              </div>
            </div>
          </div>
        </div>

        {((onThemeChange && !partyStarted) || onStartParty) && (
          <div className="y2k-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5">
            {onThemeChange && !partyStarted ? (
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-purple-100">Choose party theme</span>
                  {savingTheme && <span className="text-sky-300">Saving...</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {THEME_OPTIONS.map((opt) => {
                    const active = partyTheme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={savingTheme}
                        onClick={() => onThemeChange(opt.id)}
                        className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                          active
                            ? 'border-pink-400 bg-pink-500/20 text-white shadow-[0_0_16px_rgba(255,61,154,0.28)]'
                            : 'border-pink-300/20 bg-[#12052a]/70 text-purple-200/85 hover:border-pink-300/45 hover:text-white'
                        }`}
                      >
                        <span
                          className={`h-4 w-4 shrink-0 rounded bg-gradient-to-br ${opt.swatchClass} border border-white/25`}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs font-medium text-purple-200/80">
                Theme locked: <span className="font-semibold text-pink-300">{themeConfig.label}</span>
              </p>
            )}

            {onStartParty && (
              <button
                type="button"
                disabled={!hasQueued}
                onClick={onStartParty}
                className="y2k-btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{hasQueued ? `Start (${queuedCount} queued)` : 'Start Party'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const embedSrc = `https://www.youtube.com/embed/${encodeURIComponent(
    currentEntry.videoId
  )}?rel=0&playsinline=1&enablejsapi=1&modestbranding=1&autoplay=1`;
  const mergedCallout = getMergedCallout(currentEntry);

  return (
    <div className="space-y-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-pink-300/30 bg-[#0c041b] shadow-[0_14px_40px_rgba(9,2,24,0.65)]">
        {activeFrameSrc && (
          <img
            src={activeFrameSrc}
            alt={`${themeConfig.label} decorative stage frame`}
            referrerPolicy="no-referrer"
            onError={() => {
              if (usingCustomFrame) setCustomFrameFailed(true);
            }}
            className={`pointer-events-none absolute inset-0 h-full w-full ${isOverlayFrame ? 'z-20' : 'z-0'} ${activeFrameImgClass}`}
          />
        )}

        <div className={`absolute z-10 overflow-hidden bg-black shadow-2xl ${activeFrameSrc && !isOverlayFrame ? 'ring-1 ring-pink-200/30' : ''} ${windowInsetClass}`}>
          {showIntro ? (
            <UpNextPresenter
              entry={currentEntry}
              theme={partyTheme}
              onStartNow={handleStartNow}
            />
          ) : (
            <iframe
              key={`${currentEntry.id}-${currentEntry.videoId}`}
              ref={iframeRef}
              src={embedSrc}
              title={`${currentEntry.songTitle} karaoke video`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 h-full w-full border-0"
            />
          )}

          {!showIntro && embedError && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#14052e]/95 px-6 text-center">
              <p className="font-display text-xl font-semibold text-white">
                This YouTube video blocked embedding
              </p>
              <p className="mt-2 max-w-md text-sm text-[#d6c2ea]">
                The uploader disabled playback inside external sites. Switch to an embeddable karaoke version below or open it on YouTube.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={loadAlternates}
                  className="y2k-btn-primary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Find embeddable version</span>
                </button>
                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(currentEntry.videoId)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="y2k-btn-secondary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open on YouTube</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-pink-300/20 pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-pink-300">
            <span className="font-semibold">Now singing</span>
            {getTotalPeople(currentEntry.singers) >= 2 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-sky-300">
                  {getGroupBadgeText(getTotalPeople(currentEntry.singers))}
                </span>
              </>
            )}
            {partyTheme !== 'classic' && (
              <>
                <span aria-hidden="true">·</span>
                <span className={themeConfig.accentTextClass}>{themeConfig.label} frame</span>
              </>
            )}
          </div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white y2k-glow-text sm:text-[1.75rem]">
            {formatSingers(currentEntry.singers)}
          </h2>
          <p className="text-sm text-[#d6c2ea]">
            <span className="text-white font-semibold">{currentEntry.songTitle}</span>
            {currentEntry.artist ? ` · ${currentEntry.artist}` : ''}
            {' · '}
            <span className="font-mono tabular-nums text-sky-200">{formatDuration(currentEntry.durationSeconds)}</span>
          </p>
          {mergedCallout && (
            <p className="text-xs font-medium text-emerald-300">{mergedCallout}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => (swapOpen ? setSwapOpen(false) : loadAlternates())}
            className="y2k-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Switch video</span>
          </button>
          <button
            type="button"
            onClick={onAdvance}
            className="y2k-btn-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" />
            <span>{nextEntry ? 'Finish & Play Next' : 'Finish Song'}</span>
          </button>
        </div>
      </div>

      {swapOpen && (
        <div className="y2k-card rounded-2xl p-4 animate-fade-in">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Embeddable karaoke versions</h3>
            <button
              type="button"
              onClick={() => setSwapOpen(false)}
              className="text-xs text-[#d6c2ea] hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          {swapping && <p className="text-sm text-[#d6c2ea]">Checking embeddable YouTube videos...</p>}
          {swapError && <p className="text-sm text-rose-300">{swapError}</p>}
          {!swapping && !swapError && alternates.length === 0 && (
            <p className="text-sm text-[#d6c2ea]">No other embeddable karaoke versions found.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {alternates.map((alt) => (
              <button
                key={alt.videoId}
                type="button"
                onClick={async () => {
                  try {
                    await onSwapVideo(currentEntry.id, alt);
                    setSwapOpen(false);
                  } catch (err) {
                    setSwapError(err instanceof Error ? err.message : 'Could not swap video.');
                  }
                }}
                className="flex items-center gap-3 rounded-xl border border-pink-300/20 bg-[#12052a]/80 p-2.5 text-left transition-colors hover:border-pink-400 cursor-pointer"
              >
                <img
                  src={alt.thumbnail}
                  alt={alt.title}
                  referrerPolicy="no-referrer"
                  className="h-12 w-20 shrink-0 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">{alt.title}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#d6c2ea] tabular-nums">
                    {alt.channel} · {alt.durationText}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
