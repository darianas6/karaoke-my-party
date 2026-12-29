import { useState } from 'react';
import { X } from 'lucide-react';
import type { PartyTheme, RoomSettings } from '../types/karaoke.ts';
import { THEME_OPTIONS, getSafeFrameUrl } from '../lib/themes.ts';

interface SettingsModalProps {
  settings: RoomSettings;
  onSave: (patch: Partial<RoomSettings>) => Promise<void>;
  onClearQueue: (scope: 'queued' | 'completed' | 'all') => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  onSave,
  onClearQueue,
  onClose,
}: SettingsModalProps) {
  const [title, setTitle] = useState(settings.title);
  const [partyLimitMinutes, setPartyLimitMinutes] = useState(settings.partyLimitMinutes);
  const [partyTheme, setPartyTheme] = useState<PartyTheme>(settings.partyTheme ?? 'classic');
  const [customFrameUrl, setCustomFrameUrl] = useState(settings.customFrameUrl ?? '');
  const [frameError, setFrameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const clampedMinutes = Math.max(60, Math.min(480, partyLimitMinutes));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = customFrameUrl.trim();
    if (trimmedUrl && !getSafeFrameUrl(trimmedUrl)) {
      setFrameError('Enter a valid https:// image URL or leave blank to use the theme placeholder frame.');
      return;
    }
    setFrameError(null);
    setSaving(true);
    try {
      await onSave({
        title: title.trim() || settings.title,
        partyLimitMinutes: Math.max(60, Math.min(480, Math.round(Number(partyLimitMinutes) || 120))),
        ...(settings.partyStarted ? {} : { partyTheme }),
        customFrameUrl: trimmedUrl,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#090216]/80 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="y2k-card relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 shadow-2xl animate-fade-in">
        <img
          src="/assets/aistudio/image_fb5d871e.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-2 -top-2 h-11 w-11 opacity-85 animate-star-float"
        />

        <div className="flex items-start justify-between gap-4 pr-6">
          <h2 id="settings-modal-title" className="font-display text-2xl font-bold text-[#fff6fb] y2k-glow-text">
            Room settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-purple-200/80 hover:bg-pink-400/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-5">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-purple-200/90">Room name</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={60}
              className="y2k-input min-h-[42px] w-full rounded-xl px-3.5 text-sm"
            />
          </label>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-purple-200/90">Party theme &amp; video frame</span>
              <span className="text-sky-300/80">
                {settings.partyStarted ? 'Locked after party start' : 'Also powers stage name puns'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {THEME_OPTIONS.map((opt) => {
                const active = partyTheme === opt.id;
                const locked = Boolean(settings.partyStarted);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      if (!locked) setPartyTheme(opt.id);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                      active
                        ? 'border-pink-400 bg-pink-500/20 text-[#fff6fb] shadow-[0_0_18px_rgba(255,61,154,0.28)]'
                        : 'border-pink-300/15 bg-[#12052a]/70 text-purple-200/80 hover:border-pink-300/40 hover:text-white'
                    } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                  >
                    <span
                      className={`h-5 w-5 shrink-0 rounded-md bg-gradient-to-br ${opt.swatchClass} border border-white/25`}
                    />
                    <span className="text-xs font-semibold">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-purple-200/90">
              Custom frame image URL <span className="font-normal text-purple-300/65">(optional)</span>
            </span>
            <input
              type="text"
              value={customFrameUrl}
              onChange={(e) => {
                setCustomFrameUrl(e.target.value);
                if (frameError) setFrameError(null);
              }}
              placeholder="https://example.com/my-party-frame.png"
              className="y2k-input min-h-[42px] w-full rounded-xl px-3.5 text-sm"
            />
            {frameError ? (
              <p className="text-xs text-rose-300">{frameError}</p>
            ) : (
              <p className="text-xs text-purple-300/70">
                Leave blank to use the selected theme&apos;s built-in placeholder frame around the stage video.
              </p>
            )}
          </label>

          <div className="space-y-2 border-t border-pink-300/20 pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-purple-200/90">
                Party time cap ({Math.floor(clampedMinutes / 60)}h {clampedMinutes % 60}m)
              </span>
              <input
                type="number"
                min={60}
                max={480}
                value={partyLimitMinutes}
                onChange={(e) => setPartyLimitMinutes(Number(e.target.value))}
                className="y2k-input w-20 rounded-lg px-2 py-1 text-right font-mono text-sm font-bold text-pink-300 tabular-nums"
              />
            </div>
            <input
              type="range"
              min={60}
              max={480}
              step={15}
              value={clampedMinutes}
              onChange={(e) => setPartyLimitMinutes(Number(e.target.value))}
              className="w-full accent-pink-500 cursor-pointer"
            />
            <div className="flex justify-between font-mono text-[11px] text-sky-300/75 tabular-nums">
              <span>1 hr (60 min)</span>
              <span>8 hrs (480 min)</span>
            </div>
            <p className="text-xs text-purple-300/70">
              Passed songs and the current queue always sum together toward this limit.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pink-300/20 pt-4">
            {!confirmClearAll ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onClearQueue('completed')}
                  className="text-xs font-medium text-purple-200/80 hover:text-white cursor-pointer"
                >
                  Clear sung history
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="text-xs font-medium text-rose-300 hover:text-rose-200 cursor-pointer"
                >
                  Clear entire queue
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-200">Remove all songs?</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onClearQueue('all');
                    setConfirmClearAll(false);
                    onClose();
                  }}
                  className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                >
                  Yes, clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="text-xs text-purple-200/80 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="y2k-btn-secondary min-h-[42px] rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="y2k-btn-primary min-h-[42px] rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
