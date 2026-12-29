import { useState } from 'react';
import { LogOut, Users, Check, Copy } from 'lucide-react';
import type {
  DuplicateMatchInfo,
  QueueEntry,
  RoomNotice,
  RoomState,
  YouTubeSearchResult,
} from '../types/karaoke.ts';
import {
  formatDuration,
  formatSingers,
  getGroupBadgeText,
  getTotalPeople,
} from '../types/karaoke.ts';
import {
  mergeDuoApi,
  removeEntryApi,
  respondDuoInviteApi,
  submitSongRequestApi,
} from '../lib/api.ts';
import { getThemeConfig } from '../lib/themes.ts';
import { getMergedCallout } from '../lib/puns.ts';
import { TopBar } from './TopBar.tsx';
import { PartyMeter } from './PartyMeter.tsx';
import { SongRequestPanel } from './SongRequestPanel.tsx';
import { QueueList } from './QueueList.tsx';
import { DuoPromptModal } from './DuoPromptModal.tsx';

interface GuestViewProps {
  room: RoomState;
  guestId: string;
  guestName: string;
  defaultPartySize: number;
  defaultExtraNames: string;
  connectionStatus: 'connecting' | 'live' | 'reconnecting' | 'idle';
  notice: RoomNotice | null;
  onDismissNotice: () => void;
  onRoomUpdate: (room: RoomState) => void;
  onLeave: () => void;
}

export function GuestView({
  room,
  guestId,
  guestName,
  defaultPartySize,
  defaultExtraNames,
  connectionStatus,
  notice,
  onDismissNotice,
  onRoomUpdate,
  onLeave,
}: GuestViewProps) {
  const [tab, setTab] = useState<'request' | 'queue' | 'mine'>('request');
  const [projectedAdd, setProjectedAdd] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    video?: YouTubeSearchResult;
    duplicate: DuplicateMatchInfo;
    partySize: number;
    extraNames: string;
  } | null>(null);

  const nowPlaying = room.entries.find((e) => e.status === 'playing') ?? null;
  const myActiveEntries = room.entries.filter(
    (e) => e.status !== 'completed' && e.singers.some((s) => s.guestId === guestId)
  );
  const incomingInvites = room.duoInvites.filter((inv) => inv.toGuestIds.includes(guestId));
  const themeConfig = getThemeConfig(room.settings.partyTheme);
  const nowPlayingMergedNote = nowPlaying ? getMergedCallout(nowPlaying) : null;

  const handleSelectSong = async (
    video: YouTubeSearchResult,
    partySize: number,
    extraNames: string
  ) => {
    setError(null);
    const res = await submitSongRequestApi(room.code, {
      guestId,
      guestName,
      partySize,
      extraNames,
      videoId: video.videoId,
      youtubeTitle: video.title,
      channel: video.channel,
      songTitle: video.parsedSongTitle || video.title,
      artist: video.parsedArtist,
      durationSeconds: video.durationSeconds,
      thumbnail: video.thumbnail,
    });

    if (res.status === 'added') {
      onRoomUpdate(res.room);
      setProjectedAdd(0);
      setTab('queue');
    } else if (res.status === 'duplicate') {
      onRoomUpdate(res.room);
      setPendingDuplicate({ video, duplicate: res.duplicate, partySize, extraNames });
    } else if (res.status === 'full' || res.status === 'already_in_queue') {
      setError(res.message);
    }
  };

  const openJoinDuoForEntry = (entry: QueueEntry) => {
    const active = room.entries.filter((e) => e.status === 'playing' || e.status === 'queued');
    let waitSeconds = 0;
    for (const item of active) {
      if (item.id === entry.id) break;
      waitSeconds += item.durationSeconds;
    }
    const queuePos =
      entry.status === 'playing'
        ? 0
        : active.filter((e) => e.status === 'queued').findIndex((e) => e.id === entry.id) + 1;

    setPendingDuplicate({
      partySize: defaultPartySize,
      extraNames: defaultExtraNames,
      duplicate: {
        entry,
        queuePosition: queuePos,
        estimatedWaitSeconds: waitSeconds,
        matchReason: 'same_song',
      },
    });
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="min-h-screen pb-20 text-[#fff6fb] md:pb-8">
      <TopBar
        onBrandClick={() => setTab('request')}
        navItems={[
          { id: 'request', label: 'Request Song' },
          { id: 'queue', label: `Queue (${room.metrics.queuedCount})` },
          { id: 'mine', label: `My Songs (${myActiveEntries.length})` },
        ]}
        activeNavId={tab}
        onNavSelect={(id) => setTab(id as 'request' | 'queue' | 'mine')}
        primaryActionLabel={copiedCode ? 'Copied Code' : `Room ${room.code}`}
        onPrimaryAction={handleCopyCode}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-pink-300/20 pb-4">
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-bold text-[#fff6fb] y2k-glow-text">
              {room.settings.title}
            </h1>
            <p className="mt-1 text-xs text-purple-200/80">
              Signed in as <span className="font-semibold text-[#fff6fb]">{guestName}</span>
              {defaultPartySize >= 2 ? ` · ${getGroupBadgeText(defaultPartySize)}` : ''}
              {' · '}
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 font-mono font-bold text-pink-300 hover:text-sky-300 transition-colors cursor-pointer"
              >
                <span>{room.code}</span>
                {copiedCode ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              </button>
              {' · '}
              <span className="text-sky-300/90">{connectionStatus === 'live' ? 'Live' : 'Reconnecting'}</span>
              {room.settings.partyTheme && room.settings.partyTheme !== 'classic' && (
                <>
                  {' · '}
                  <span className={themeConfig.accentTextClass}>{themeConfig.label} theme</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="y2k-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-purple-200/85 hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Leave</span>
          </button>
        </div>

        {/* Real-time incoming Duo Invites for the original singer */}
        {incomingInvites.map((invite) => (
          <div
            key={invite.id}
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-4 animate-fade-in backdrop-blur-md"
          >
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
              <div className="text-sm">
                <p className="font-semibold text-[#fff6fb]">
                  {invite.fromGuestName} asked to merge with you
                </p>
                <p className="text-xs text-emerald-200/90">
                  On "{invite.songTitle}" · Both must say yes · Adds 0:00 extra minutes
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const { room: updated } = await respondDuoInviteApi(
                    room.code,
                    invite.id,
                    guestId,
                    true
                  );
                  onRoomUpdate(updated);
                }}
                className="min-h-[40px] rounded-xl bg-emerald-400 px-4 py-1.5 text-xs font-bold text-[#0e0522] hover:bg-emerald-300 cursor-pointer"
              >
                Yes, Merge
              </button>
              <button
                type="button"
                onClick={async () => {
                  const { room: updated } = await respondDuoInviteApi(
                    room.code,
                    invite.id,
                    guestId,
                    false
                  );
                  onRoomUpdate(updated);
                }}
                className="y2k-btn-secondary min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                No, Keep Separate
              </button>
            </div>
          </div>
        ))}

        {notice && (
          <div
            className={`mb-4 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm animate-fade-in backdrop-blur-md ${
              notice.kind === 'duo'
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                : 'border-pink-300/30 bg-[#1f0a45]/85 text-[#fff6fb]'
            }`}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={onDismissNotice}
              className="text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-rose-400/45 bg-rose-500/15 px-4 py-3 text-sm text-rose-100 backdrop-blur-md">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-xs cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="y2k-card rounded-2xl p-5">
              <PartyMeter
                metrics={room.metrics}
                settings={room.settings}
                projectedAddSeconds={projectedAdd}
              />
            </div>

            {tab === 'request' && (
              <div className="y2k-card rounded-2xl p-5 sm:p-6">
                <SongRequestPanel
                  entries={room.entries}
                  metrics={room.metrics}
                  settings={room.settings}
                  currentGuestId={guestId}
                  defaultPartySize={defaultPartySize}
                  defaultExtraNames={defaultExtraNames}
                  onSelectSong={handleSelectSong}
                  onHoverDuration={setProjectedAdd}
                />
              </div>
            )}

            {tab === 'queue' && (
              <div className="space-y-3">
                <h2 className="font-display text-xl font-bold text-[#fff6fb]">Live Queue</h2>
                <QueueList
                  entries={room.entries}
                  duoInvites={room.duoInvites}
                  currentGuestId={guestId}
                  isHost={false}
                  onRemove={async (entryId) => {
                    const { room: updated } = await removeEntryApi(room.code, entryId, guestId);
                    onRoomUpdate(updated);
                  }}
                  onJoinDuo={openJoinDuoForEntry}
                  emptyAction={() => setTab('request')}
                />
              </div>
            )}

            {tab === 'mine' && (
              <div className="space-y-3">
                <h2 className="font-display text-xl font-bold text-[#fff6fb]">Your songs</h2>
                {myActiveEntries.length === 0 ? (
                  <div className="y2k-card rounded-2xl px-6 py-10 text-center">
                    <p className="text-sm text-purple-200/80">You do not have any songs in the queue yet.</p>
                    <button
                      type="button"
                      onClick={() => setTab('request')}
                      className="y2k-btn-primary mt-4 min-h-[42px] rounded-xl px-5 py-2 text-sm font-bold cursor-pointer"
                    >
                      Search Karaoke Songs
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-pink-300/15 border-y border-pink-300/20">
                    {myActiveEntries.map((entry) => {
                      const totalPeople = getTotalPeople(entry.singers);
                      const isGroup = totalPeople >= 2;
                      return (
                        <div key={entry.id} className="flex items-center justify-between gap-4 py-4">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#fff6fb]">
                              {entry.songTitle}
                            </p>
                            <p className="mt-0.5 text-xs text-purple-200/80 tabular-nums">
                              {entry.status === 'playing' ? 'Now singing' : 'Waiting'}
                              {' · '}
                              {formatSingers(entry.singers)}
                              {isGroup ? ` · ${getGroupBadgeText(totalPeople)}` : ''}
                              {' · '}
                              <span className="font-mono text-sky-300">{formatDuration(entry.durationSeconds)}</span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const { room: updated } = await removeEntryApi(room.code, entry.id, guestId);
                              onRoomUpdate(updated);
                            }}
                            className="min-h-[40px] shrink-0 rounded-xl border border-rose-300/35 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/15 cursor-pointer"
                          >
                            {entry.singers.length > 1 ? 'Leave group' : 'Remove'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <aside className="space-y-6 lg:col-span-5">
            <div className="y2k-card rounded-2xl p-5">
              <p className="text-xs font-bold tracking-wide text-pink-300">Now on stage</p>
              {nowPlaying ? (
                <div className="mt-3 flex items-center gap-3">
                  <img
                    src={nowPlaying.thumbnail}
                    alt={nowPlaying.songTitle}
                    referrerPolicy="no-referrer"
                    className="h-16 w-28 shrink-0 rounded-xl border border-pink-300/25 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-lg font-bold text-[#fff6fb]">
                      {nowPlaying.songTitle}
                    </p>
                    <p className="truncate text-xs text-purple-200/80 tabular-nums">
                      {nowPlaying.artist ? `${nowPlaying.artist} · ` : ''}
                      {formatSingers(nowPlaying.singers)} ·{' '}
                      <span className="font-mono text-sky-300">{formatDuration(nowPlaying.durationSeconds)}</span>
                    </p>
                    {nowPlayingMergedNote && (
                      <p className="mt-1 text-xs font-medium text-emerald-300">{nowPlayingMergedNote}</p>
                    )}
                    {!nowPlaying.singers.some((s) => s.guestId === guestId) && (
                      <button
                        type="button"
                        onClick={() => openJoinDuoForEntry(nowPlaying)}
                        className="mt-2 text-xs font-semibold text-emerald-300 hover:underline cursor-pointer"
                      >
                        Join on stage as a duo
                      </button>
                    )}
                  </div>
                </div>
              ) : room.metrics.queuedCount > 0 ? (
                <p className="mt-2 text-sm text-purple-200/85">
                  {room.metrics.queuedCount} {room.metrics.queuedCount === 1 ? 'song' : 'songs'} queued — waiting for the host to start the party!
                </p>
              ) : (
                <p className="mt-2 text-sm text-purple-200/80">No song playing yet. Request the opener!</p>
              )}
            </div>

            <div className="hidden lg:block space-y-3">
              <h2 className="font-display text-lg font-bold text-[#fff6fb]">Live Queue</h2>
              <QueueList
                entries={room.entries}
                duoInvites={room.duoInvites}
                currentGuestId={guestId}
                isHost={false}
                onRemove={async (entryId) => {
                  const { room: updated } = await removeEntryApi(room.code, entryId, guestId);
                  onRoomUpdate(updated);
                }}
                onJoinDuo={openJoinDuoForEntry}
              />
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile bottom tab navigation (within 15% sticky height cap) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-pink-300/20 bg-[#12052a]/92 backdrop-blur-md md:hidden"
        aria-label="Guest navigation"
      >
        {[
          { id: 'request', label: 'Request' },
          { id: 'queue', label: `Queue (${room.metrics.queuedCount})` },
          { id: 'mine', label: `Mine (${myActiveEntries.length})` },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as 'request' | 'queue' | 'mine')}
              className={`min-h-[52px] text-xs font-semibold transition-colors cursor-pointer ${
                active ? 'text-pink-300 border-t-2 border-pink-400' : 'text-purple-200/75'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {pendingDuplicate && (
        <DuoPromptModal
          duplicate={pendingDuplicate.duplicate}
          metrics={room.metrics}
          requestedDurationSeconds={pendingDuplicate.video?.durationSeconds}
          joiningPartySize={pendingDuplicate.partySize}
          onMerge={async () => {
            const res = await mergeDuoApi(
              room.code,
              pendingDuplicate.duplicate.entry.id,
              guestId,
              guestName,
              undefined,
              pendingDuplicate.partySize,
              pendingDuplicate.extraNames
            );
            onRoomUpdate(res.room);
            setPendingDuplicate(null);
            setTab('queue');
          }}
          onForceSeparate={
            pendingDuplicate.video
              ? async () => {
                  const video = pendingDuplicate.video!;
                  const res = await submitSongRequestApi(room.code, {
                    guestId,
                    guestName,
                    partySize: pendingDuplicate.partySize,
                    extraNames: pendingDuplicate.extraNames,
                    videoId: video.videoId,
                    youtubeTitle: video.title,
                    channel: video.channel,
                    songTitle: video.parsedSongTitle || video.title,
                    artist: video.parsedArtist,
                    durationSeconds: video.durationSeconds,
                    thumbnail: video.thumbnail,
                    forceSeparate: true,
                  });
                  if (res.status === 'added') {
                    onRoomUpdate(res.room);
                    setPendingDuplicate(null);
                    setTab('queue');
                  } else if (res.status === 'full' || res.status === 'already_in_queue') {
                    setError(res.message);
                    setPendingDuplicate(null);
                  }
                }
              : undefined
          }
          onClose={() => setPendingDuplicate(null)}
        />
      )}
    </div>
  );
}
