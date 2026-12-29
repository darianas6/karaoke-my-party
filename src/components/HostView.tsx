import { useState } from 'react';
import { Settings, LogOut, Copy, Check } from 'lucide-react';
import type {
  DuplicateMatchInfo,
  PartyTheme,
  RoomNotice,
  RoomSettings,
  RoomState,
  YouTubeSearchResult,
} from '../types/karaoke.ts';
import {
  hostClearQueueApi,
  hostMoveEntryApi,
  hostNextApi,
  hostPlayEntryApi,
  hostSwapVideoApi,
  hostUpdateSettingsApi,
  mergeDuoApi,
  removeEntryApi,
  respondDuoInviteApi,
  submitSongRequestApi,
} from '../lib/api.ts';
import { TopBar } from './TopBar.tsx';
import { StagePlayer } from './StagePlayer.tsx';
import { PartyMeter } from './PartyMeter.tsx';
import { QueueList } from './QueueList.tsx';
import { SongRequestPanel } from './SongRequestPanel.tsx';
import { DuoPromptModal } from './DuoPromptModal.tsx';
import { ShareRoomModal } from './ShareRoomModal.tsx';
import { SettingsModal } from './SettingsModal.tsx';

interface HostViewProps {
  room: RoomState;
  hostToken: string;
  hostGuestId: string;
  hostName: string;
  connectionStatus: 'connecting' | 'live' | 'reconnecting' | 'idle';
  notice: RoomNotice | null;
  onDismissNotice: () => void;
  onRoomUpdate: (room: RoomState) => void;
  onLeave: () => void;
}

export function HostView({
  room,
  hostToken,
  hostGuestId,
  hostName,
  connectionStatus,
  notice,
  onDismissNotice,
  onRoomUpdate,
  onLeave,
}: HostViewProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectedAdd, setProjectedAdd] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [manualAddReset, setManualAddReset] = useState(0);
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    video: YouTubeSearchResult;
    duplicate: DuplicateMatchInfo;
    singerId: string;
    singerName: string;
    partySize: number;
    extraNames: string;
  } | null>(null);

  const currentEntry = room.entries.find((e) => e.status === 'playing') ?? null;
  const nextEntry = room.entries.find((e) => e.status === 'queued') ?? null;
  const onlineGuests = room.guests.filter((g) => g.isOnline);

  const resolveManualSingerId = (name: string): string => {
    const clean = name.trim();
    if (!clean || clean.toLowerCase() === hostName.trim().toLowerCase()) {
      return hostGuestId;
    }
    const slug = clean
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    return slug ? `manual_${slug}` : hostGuestId;
  };

  const handleSelectSong = async (
    video: YouTubeSearchResult,
    partySize: number,
    extraNames: string,
    _existingMatch?: DuplicateMatchInfo,
    singerNameInput?: string
  ): Promise<boolean> => {
    setActionError(null);
    const effectiveName = (singerNameInput || hostName).trim() || hostName;
    const effectiveGuestId = resolveManualSingerId(effectiveName);
    const res = await submitSongRequestApi(room.code, {
      guestId: effectiveGuestId,
      guestName: effectiveName,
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
      return true;
    } else if (res.status === 'duplicate') {
      onRoomUpdate(res.room);
      setPendingDuplicate({
        video,
        duplicate: res.duplicate,
        singerId: effectiveGuestId,
        singerName: effectiveName,
        partySize,
        extraNames,
      });
    } else if (res.status === 'full' || res.status === 'already_in_queue') {
      setActionError(res.message);
    }
    return false;
  };

  const handleAdvance = async () => {
    try {
      const { room: updated } = await hostNextApi(room.code, hostToken);
      onRoomUpdate(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not advance stage.');
    }
  };

  const handleThemeChange = async (partyTheme: PartyTheme) => {
    if (room.settings.partyStarted) return;
    setActionError(null);
    setSavingTheme(true);
    try {
      const { room: updated } = await hostUpdateSettingsApi(
        room.code,
        { partyTheme },
        hostToken
      );
      onRoomUpdate(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update party theme.');
    } finally {
      setSavingTheme(false);
    }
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

  const scrollToManualAdd = () => {
    document.getElementById('host-manual-add')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="min-h-screen text-[#fff6fb]">
      <TopBar
        onBrandClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        navItems={[]}
        onNavSelect={() => {}}
        primaryActionLabel={room.code}
        onPrimaryAction={() => setShareOpen(true)}
      />

      <main className="mx-auto max-w-[1680px] px-4 py-5 sm:px-5 lg:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-pink-300/20 pb-5">
          <div className="min-w-0 space-y-1">
            <h1 className="truncate font-display text-2xl font-bold tracking-tight text-[#fff6fb] y2k-glow-text sm:text-3xl">
              {room.settings.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-purple-200/80 tabular-nums">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-pink-300 hover:text-sky-300 transition-colors cursor-pointer"
                title="Copy room code"
              >
                <span>{room.code}</span>
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <span aria-hidden="true" className="text-pink-300/50">·</span>
              <span>{onlineGuests.length} connected</span>
              <span aria-hidden="true" className="text-pink-300/50">·</span>
              <span className="text-sky-300/90">{connectionStatus === 'live' ? 'Synced live' : 'Syncing...'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="y2k-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-pink-300" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={onLeave}
              title="Exit room"
              aria-label="Exit room"
              className="y2k-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-purple-200/85 hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`mb-5 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm animate-fade-in backdrop-blur-md ${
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

        {actionError && (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-rose-400/45 bg-rose-500/15 px-4 py-3 text-sm text-rose-100 backdrop-blur-md">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs underline-offset-2 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="space-y-6 min-w-0">
            <StagePlayer
              currentEntry={currentEntry}
              nextEntry={nextEntry}
              partyTheme={room.settings.partyTheme}
              customFrameUrl={room.settings.customFrameUrl}
              autoAdvance
              onAdvance={handleAdvance}
              onSwapVideo={async (entryId, video) => {
                const { room: updated } = await hostSwapVideoApi(
                  room.code,
                  entryId,
                  {
                    videoId: video.videoId,
                    title: video.title,
                    channel: video.channel,
                    durationSeconds: video.durationSeconds,
                  },
                  hostToken
                );
                onRoomUpdate(updated);
              }}
              onOpenAddSong={scrollToManualAdd}
              onOpenShare={() => setShareOpen(true)}
              onThemeChange={handleThemeChange}
              onStartParty={handleAdvance}
              partyStarted={Boolean(room.settings.partyStarted)}
              queuedCount={room.metrics.queuedCount}
              savingTheme={savingTheme}
              roomCode={room.code}
            />
          </section>

          <aside className="space-y-5 min-w-0">
            <div
              id="host-manual-add"
              className="y2k-card rounded-2xl p-4"
            >
              <SongRequestPanel
                entries={room.entries}
                metrics={room.metrics}
                settings={room.settings}
                currentGuestId={hostGuestId}
                askSingerName
                resolveSingerId={resolveManualSingerId}
                onSelectSong={handleSelectSong}
                onHoverDuration={setProjectedAdd}
                title="Host manual add"
                compact
                resetSignal={manualAddReset}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-[#fff6fb]">Up next</h2>
                <span className="font-mono text-xs text-sky-300/90 tabular-nums">
                  {room.metrics.queuedCount} queued
                </span>
              </div>
              <QueueList
                entries={room.entries}
                duoInvites={room.duoInvites}
                currentGuestId={hostGuestId}
                isHost
                showCompleted
                onPlayNow={async (entryId) => {
                  const { room: updated } = await hostPlayEntryApi(room.code, entryId, hostToken);
                  onRoomUpdate(updated);
                }}
                onMove={async (entryId, direction) => {
                  const { room: updated } = await hostMoveEntryApi(room.code, entryId, direction, hostToken);
                  onRoomUpdate(updated);
                }}
                onRemove={async (entryId) => {
                  const { room: updated } = await removeEntryApi(room.code, entryId, hostGuestId, hostToken);
                  onRoomUpdate(updated);
                }}
                onJoinDuo={() => {}}
                onResolveInvite={async (inviteId, accept) => {
                  const { room: updated } = await respondDuoInviteApi(
                    room.code,
                    inviteId,
                    hostGuestId,
                    accept,
                    hostToken
                  );
                  onRoomUpdate(updated);
                }}
                emptyAction={() => setShareOpen(true)}
                emptyActionLabel="Share Room Code"
              />
            </div>

            <div className="y2k-card rounded-2xl p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-purple-200/85">Party queue timer</span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="text-xs font-semibold text-pink-300 hover:text-sky-300 transition-colors cursor-pointer"
                >
                  Adjust cap
                </button>
              </div>
              <PartyMeter
                metrics={room.metrics}
                settings={room.settings}
                projectedAddSeconds={projectedAdd}
              />
            </div>
          </aside>
        </div>
      </main>

      {shareOpen && (
        <ShareRoomModal
          roomCode={room.code}
          roomTitle={room.settings.title}
          onlineCount={onlineGuests.length}
          onClose={() => setShareOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={room.settings}
          onSave={async (patch: Partial<RoomSettings>) => {
            const { room: updated } = await hostUpdateSettingsApi(room.code, patch, hostToken);
            onRoomUpdate(updated);
          }}
          onClearQueue={async (scope) => {
            const { room: updated } = await hostClearQueueApi(room.code, scope, hostToken);
            onRoomUpdate(updated);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {pendingDuplicate && (
        <DuoPromptModal
          duplicate={pendingDuplicate.duplicate}
          metrics={room.metrics}
          requestedDurationSeconds={pendingDuplicate.video.durationSeconds}
          joiningPartySize={pendingDuplicate.partySize}
          onMerge={async () => {
            const res = await mergeDuoApi(
              room.code,
              pendingDuplicate.duplicate.entry.id,
              pendingDuplicate.singerId,
              pendingDuplicate.singerName,
              hostToken,
              pendingDuplicate.partySize,
              pendingDuplicate.extraNames
            );
            onRoomUpdate(res.room);
            setProjectedAdd(0);
            setManualAddReset((n) => n + 1);
            setPendingDuplicate(null);
          }}
          onForceSeparate={async () => {
            const res = await submitSongRequestApi(room.code, {
              guestId: pendingDuplicate.singerId,
              guestName: pendingDuplicate.singerName,
              partySize: pendingDuplicate.partySize,
              extraNames: pendingDuplicate.extraNames,
              videoId: pendingDuplicate.video.videoId,
              youtubeTitle: pendingDuplicate.video.title,
              channel: pendingDuplicate.video.channel,
              songTitle: pendingDuplicate.video.parsedSongTitle || pendingDuplicate.video.title,
              artist: pendingDuplicate.video.parsedArtist,
              durationSeconds: pendingDuplicate.video.durationSeconds,
              thumbnail: pendingDuplicate.video.thumbnail,
              forceSeparate: true,
            });
            if (res.status === 'added') {
              onRoomUpdate(res.room);
              setProjectedAdd(0);
              setManualAddReset((n) => n + 1);
              setPendingDuplicate(null);
            } else if (res.status === 'full' || res.status === 'already_in_queue') {
              setActionError(res.message);
              setPendingDuplicate(null);
            }
          }}
          onClose={() => setPendingDuplicate(null)}
        />
      )}
    </div>
  );
}
