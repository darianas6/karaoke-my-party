import { useEffect, useState } from 'react';
import { Play, Sparkles, Users } from 'lucide-react';
import type { PartyTheme, QueueEntry } from '../types/karaoke.ts';
import {
  formatDuration,
  formatSingers,
  getGroupBadgeText,
  getTotalPeople,
} from '../types/karaoke.ts';
import { getIntroPun, getMergedCallout } from '../lib/puns.ts';
import { getThemeConfig } from '../lib/themes.ts';

interface UpNextPresenterProps {
  entry: QueueEntry;
  theme: PartyTheme;
  durationMs?: number;
  onStartNow: () => void;
}

export function UpNextPresenter({
  entry,
  theme,
  durationMs = 6000,
  onStartNow,
}: UpNextPresenterProps) {
  const [progress, setProgress] = useState(0);
  const themeConfig = getThemeConfig(theme);
  const pun = getIntroPun(entry, theme);
  const mergedCallout = getMergedCallout(entry);
  const totalPeople = getTotalPeople(entry.singers);
  const isGroup = totalPeople >= 2;

  useEffect(() => {
    const startedAt = Date.now();
    setProgress(0);
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (elapsed >= durationMs) {
        window.clearInterval(interval);
        onStartNow();
      }
    }, 80);
    return () => window.clearInterval(interval);
  }, [entry.id, durationMs, onStartNow]);

  const secondsLeft = Math.max(0, Math.ceil(((100 - progress) / 100) * (durationMs / 1000)));

  return (
    <div
      className={`absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden px-4 py-5 text-center sm:px-8 ${themeConfig.presenterBgClass}`}
    >
      {theme === 'classic' && (
        <img
          src="/assets/aistudio/image_824d2ae5.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50 mix-blend-screen"
        />
      )}
      <img
        src="/assets/aistudio/image_fb5d871e.png"
        alt=""
        aria-hidden="true"
        className="animate-star-float pointer-events-none absolute left-3 top-3 h-10 w-10 object-contain drop-shadow-[0_0_12px_rgba(255,216,107,0.6)] sm:h-12 sm:w-12"
      />
      <img
        src="/assets/aistudio/image_4451fa62.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-5 right-4 h-9 w-9 rotate-12 object-contain opacity-90 sm:h-11 sm:w-11"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#12042a]/40 via-[#12042a]/35 to-[#0b031a]/75" />

      <div className="relative z-10 flex max-w-xl flex-col items-center space-y-2.5 sm:space-y-3.5 animate-fade-in">
        <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] uppercase ${themeConfig.accentTextClass}`}>
          <Sparkles className="h-3.5 w-3.5" />
          <span>Up next</span>
          {isGroup && (
            <>
              <span aria-hidden="true">·</span>
              <span>{getGroupBadgeText(totalPeople)}</span>
            </>
          )}
        </div>

        <h2 className="font-display text-2xl font-semibold leading-tight tracking-tight text-white y2k-glow-text sm:text-4xl">
          {formatSingers(entry.singers)}
        </h2>

        <p className="max-w-md text-sm leading-relaxed text-[#f5ebff] sm:text-base">
          {pun}
        </p>

        {mergedCallout && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/45 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 sm:text-sm">
            <Users className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>{mergedCallout}</span>
          </div>
        )}

        <p className="text-xs text-[#d6c2ea] sm:text-sm">
          <span className="font-semibold text-white">{entry.songTitle}</span>
          {entry.artist ? ` · ${entry.artist}` : ''}
          {' · '}
          <span className="font-mono tabular-nums text-sky-200">{formatDuration(entry.durationSeconds)}</span>
        </p>

        <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStartNow}
            className="y2k-btn-primary inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer sm:text-sm"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Start Singing Now</span>
          </button>
          <span className="font-mono text-xs text-[#d6c2ea] tabular-nums">
            Starting in {secondsLeft}s
          </span>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 h-1.5 bg-white/[0.12]">
        <div
          className={`h-full transition-[width] duration-75 ease-linear ${themeConfig.accentBgClass}`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
