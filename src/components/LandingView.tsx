import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { PartyTheme } from '../types/karaoke.ts';
import { KMP_LOGO_URL, TopBar } from './TopBar.tsx';
import { PartySizePicker } from './PartySizePicker.tsx';

interface LandingViewProps {
  initialRoomCode: string;
  onHostRoom: (input: {
    title: string;
    hostName: string;
    partyLimitMinutes: number;
    partyTheme: PartyTheme;
  }) => Promise<void>;
  onJoinRoom: (input: { code: string; name: string; partySize: number; extraNames: string }) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const GOLD_GLITTER_STAR = '/assets/aistudio/image_fb5d871e.png';
const GOLD_PATCH_STAR = '/assets/aistudio/image_4451fa62.png';
const RAINBOW_STARS_BG = '/assets/aistudio/image_22283a07.png';
const MUSIC_NOTES_BG = '/assets/aistudio/image_824d2ae5.png';

export function LandingView({
  initialRoomCode,
  onHostRoom,
  onJoinRoom,
  error,
  clearError,
}: LandingViewProps) {
  const [mode, setMode] = useState<'host' | 'join' | 'how'>(initialRoomCode ? 'join' : 'host');
  const [roomTitle, setRoomTitle] = useState('Friday Karaoke Night');
  const [hostName, setHostName] = useState('Host');
  const [limitMinutes, setLimitMinutes] = useState(120);
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [guestName, setGuestName] = useState('');
  const [partySize, setPartySize] = useState(1);
  const [extraNames, setExtraNames] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode.toUpperCase());
      setMode('join');
    }
  }, [initialRoomCode]);

  const handleHostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setSubmitting(true);
    try {
      await onHostRoom({
        title: roomTitle.trim() || 'Karaoke My Party Night',
        hostName: hostName.trim() || 'Host',
        partyLimitMinutes: Math.max(60, Math.min(480, Number(limitMinutes) || 120)),
        partyTheme: 'classic',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    if (!joinCode.trim() || !guestName.trim()) return;
    setSubmitting(true);
    try {
      await onJoinRoom({
        code: joinCode.trim().toUpperCase(),
        name: guestName.trim(),
        partySize,
        extraNames: '',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen text-[#fff6fb]">
      <TopBar
        onBrandClick={() => {
          clearError();
          setMode('host');
        }}
        navItems={[
          { id: 'host', label: 'Host Room' },
          { id: 'how', label: 'How It Works' },
        ]}
        activeNavId={mode}
        onNavSelect={(id) => {
          clearError();
          setMode(id === 'how' ? 'how' : 'host');
        }}
        primaryActionLabel={mode === 'host' ? 'Join a Room' : 'Host a Room'}
        onPrimaryAction={() => {
          clearError();
          setMode(mode === 'host' ? 'join' : 'host');
        }}
      />

      <main
        className={`mx-auto px-4 py-6 sm:px-6 lg:px-8 ${
          mode === 'how' ? 'max-w-[1440px] lg:py-10' : 'max-w-3xl lg:py-7'
        }`}
      >
        <section
          className={
            mode === 'how'
              ? 'grid gap-8 lg:grid-cols-12 lg:items-stretch lg:gap-12'
              : 'flex flex-col items-center gap-5'
          }
        >
          {mode !== 'how' && (
            <div className="relative flex min-h-[120px] w-full flex-col items-center justify-center overflow-hidden rounded-3xl border border-pink-300/35 bg-[#19083c] shadow-[0_12px_36px_rgba(255,46,151,0.26)] sm:min-h-[145px]">
              <img
                src={RAINBOW_STARS_BG}
                alt="Sparkling pink and blue Y2K pixel starfield"
                className="absolute inset-0 h-full w-full object-cover opacity-80"
              />
              <img
                src={MUSIC_NOTES_BG}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55 mix-blend-screen"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#12042a]/85 via-[#1f0a45]/30 to-[#12042a]/40" />

              <img
                src={GOLD_GLITTER_STAR}
                alt=""
                aria-hidden="true"
                className="animate-star-float pointer-events-none absolute left-4 top-3 h-9 w-9 object-contain drop-shadow-[0_0_14px_rgba(255,216,107,0.65)] sm:left-6 sm:top-4 sm:h-11 sm:w-11"
              />
              <img
                src={GOLD_PATCH_STAR}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute right-4 bottom-3 h-8 w-8 rotate-12 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)] sm:right-6 sm:bottom-4 sm:h-10 sm:w-10"
              />

              <div className="relative z-10 flex flex-col items-center px-5 py-3 text-center">
                <img
                  src={KMP_LOGO_URL}
                  alt="Karaoke My Party logo"
                  className="w-full max-w-[200px] object-contain drop-shadow-[0_6px_22px_rgba(255,46,151,0.55)] sm:max-w-[250px]"
                />
              </div>
            </div>
          )}

          <div
            className={
              mode === 'how'
                ? 'flex flex-col justify-center gap-6 lg:col-span-6'
                : 'flex w-full flex-col items-center gap-5'
            }
          >
            <h1
              className={`font-display text-4xl font-semibold leading-[1.06] tracking-tight text-white y2k-glow-text sm:text-5xl lg:text-[3.4rem] ${
                mode === 'how' ? 'text-left' : 'text-center'
              }`}
            >
              Karaoke Your Party!
            </h1>

            <div className="y2k-card relative w-full max-w-2xl overflow-hidden rounded-3xl p-6 sm:p-7">
              {mode !== 'how' && (
                <div
                  className="mb-6 inline-grid w-full grid-cols-2 gap-1 rounded-2xl border border-pink-300/20 bg-[#110427]/80 p-1"
                  role="tablist"
                  aria-label="Room mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'host'}
                    onClick={() => {
                      clearError();
                      setMode('host');
                    }}
                    className={`min-h-[42px] rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      mode === 'host'
                        ? 'bg-gradient-to-r from-pink-500/85 to-fuchsia-500/85 text-white shadow-[0_2px_12px_rgba(255,46,151,0.35)]'
                        : 'text-[#d6c2ea] hover:text-white'
                    }`}
                  >
                    Host a Room
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'join'}
                    onClick={() => {
                      clearError();
                      setMode('join');
                    }}
                    className={`min-h-[42px] rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      mode === 'join'
                        ? 'bg-gradient-to-r from-pink-500/85 to-fuchsia-500/85 text-white shadow-[0_2px_12px_rgba(255,46,151,0.35)]'
                        : 'text-[#d6c2ea] hover:text-white'
                    }`}
                  >
                    Join with Code
                  </button>
                </div>
              )}

              {mode === 'how' ? (
                <div className="space-y-5 animate-fade-in">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                      Welcome to Karaoke My Party
                    </p>
                    <h2 className="font-display text-2xl font-semibold text-white">
                      Your live karaoke stage and shared song queue
                    </h2>
                    <p className="text-sm leading-relaxed text-[#d6c2ea]">
                      Karaoke My Party turns one big screen into the main karaoke stage while guests request songs straight from their phones—no extra downloads, no clipboards, and no lost turns.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-pink-300">
                      Main features
                    </h3>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-2xl border border-pink-300/20 bg-[#110427]/65 p-3.5">
                        <p className="text-sm font-semibold text-white">Live phone queue</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#d6c2ea]">
                          Guests join with a room code or QR scan to search YouTube karaoke tracks and add songs in real time.
                        </p>
                      </div>
                      <div className="rounded-2xl border border-pink-300/20 bg-[#110427]/65 p-3.5">
                        <p className="text-sm font-semibold text-white">Themed stage frames</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#d6c2ea]">
                          Pick No Theme, Birthday, Garden, K-Pop, or Rock and Roll before starting—each with playful singer-intro puns.
                        </p>
                      </div>
                      <div className="rounded-2xl border border-pink-300/20 bg-[#110427]/65 p-3.5">
                        <p className="text-sm font-semibold text-white">Smart party time cap</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#d6c2ea]">
                          Tracks played and queued minutes together (1–8 hrs) and pauses new requests once the night fills up.
                        </p>
                      </div>
                      <div className="rounded-2xl border border-pink-300/20 bg-[#110427]/65 p-3.5">
                        <p className="text-sm font-semibold text-white">Mutual duo &amp; group merges</p>
                        <p className="mt-1 text-xs leading-relaxed text-[#d6c2ea]">
                          When guests pick the same song, both sides can agree to team up—adding zero extra time to the queue.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200">
                      Where to start
                    </h3>
                    <div className="space-y-2 rounded-2xl border border-pink-300/20 bg-[#110427]/65 p-4 text-sm leading-relaxed text-[#d6c2ea]">
                      <p>
                        <span className="font-semibold text-white">Hosting a party:</span> Select <span className="font-medium text-pink-200">Host Room</span> at the top, pick a room name and time limit, and open the stage. Share your room code or QR code, choose your theme right under the screen, add any songs manually if you&apos;d like, and hit <span className="font-medium text-white">Start Party</span> when everyone is ready.
                      </p>
                      <p>
                        <span className="font-semibold text-white">Joining as a singer:</span> Click <span className="font-medium text-sky-200">Join a Room</span>, enter your host&apos;s room code, pick how many are singing, enter your singer or group name, and search for your song.
                      </p>
                    </div>
                  </div>
                </div>
              ) : mode === 'host' ? (
                <form onSubmit={handleHostSubmit} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#d6c2ea]">Room name</span>
                      <input
                        type="text"
                        value={roomTitle}
                        onChange={(e) => setRoomTitle(e.target.value)}
                        maxLength={60}
                        placeholder="Friday Karaoke Night"
                        className="y2k-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#d6c2ea]">Your name</span>
                      <input
                        type="text"
                        value={hostName}
                        onChange={(e) => setHostName(e.target.value)}
                        maxLength={32}
                        placeholder="Host"
                        className="y2k-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                      />
                    </label>
                  </div>

                  <label className="block space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#d6c2ea]">Total party time cap</span>
                      <span className="font-mono font-semibold text-pink-300 tabular-nums">
                        {limitMinutes} min ({Math.floor(limitMinutes / 60)}h {limitMinutes % 60}m)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={480}
                      step={15}
                      value={limitMinutes}
                      onChange={(e) => setLimitMinutes(Number(e.target.value))}
                      className="w-full accent-pink-500 cursor-pointer"
                    />
                    <div className="flex justify-between font-mono text-[11px] text-[#a88ec9] tabular-nums">
                      <span>1 hr (60 min)</span>
                      <span>8 hrs (480 min)</span>
                    </div>
                  </label>

                  {error && (
                    <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-100">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="y2k-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    <span>{submitting ? 'Creating room...' : 'Open Stage & Get Room Code'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinSubmit} className="space-y-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#d6c2ea]">Room code</span>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) =>
                        setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))
                      }
                      placeholder="K7M4P"
                      required
                      className="y2k-input min-h-[44px] w-full rounded-xl px-3.5 font-mono text-base font-semibold tracking-[0.2em]"
                    />
                  </label>

                  <PartySizePicker
                    partySize={partySize}
                    extraNames={extraNames}
                    onPartySizeChange={setPartySize}
                    onExtraNamesChange={setExtraNames}
                    label="How many singing?"
                    hideExtraNames
                  />

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#d6c2ea]">
                      Singers names/group name
                    </span>
                    <input
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      maxLength={60}
                      placeholder="Maya, Alex & Sam"
                      required
                      className="y2k-input min-h-[44px] w-full rounded-xl px-3.5 text-sm"
                    />
                  </label>

                  {error && (
                    <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-sm text-rose-100">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !joinCode.trim() || !guestName.trim()}
                    className="y2k-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <span>{submitting ? 'Joining...' : 'Join Karaoke Queue'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}
            </div>
          </div>

          {mode === 'how' && (
            <div className="relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-3xl border border-pink-300/35 bg-[#19083c] shadow-[0_16px_50px_rgba(255,46,151,0.25)] lg:col-span-6 lg:min-h-[540px]">
              <img
                src={RAINBOW_STARS_BG}
                alt="Sparkling pink and blue Y2K pixel starfield"
                className="absolute inset-0 h-full w-full object-cover opacity-80"
              />
              <img
                src={MUSIC_NOTES_BG}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55 mix-blend-screen"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#12042a]/90 via-[#1f0a45]/35 to-[#12042a]/45" />

              <img
                src={GOLD_GLITTER_STAR}
                alt=""
                aria-hidden="true"
                className="animate-star-float pointer-events-none absolute left-5 top-5 h-16 w-16 object-contain drop-shadow-[0_0_16px_rgba(255,216,107,0.65)] sm:h-20 sm:w-20"
              />
              <img
                src={GOLD_PATCH_STAR}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute right-5 top-6 h-14 w-14 rotate-12 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)] sm:h-16 sm:w-16"
              />

              <div className="relative z-10 flex flex-col items-center px-6 text-center">
                <img
                  src={KMP_LOGO_URL}
                  alt="Karaoke My Party logo"
                  className="w-full max-w-[380px] object-contain drop-shadow-[0_8px_28px_rgba(255,46,151,0.55)]"
                />
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
