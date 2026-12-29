import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOM_CODE_REGEX,
  YOUTUBE_ID_REGEX,
  areSongsSame,
  buildNormalizedSongKey,
  clampPartySize,
  getTotalPeople,
} from '../src/types/karaoke.ts';
import type {
  CapMode,
  DuoInvite,
  DuoMode,
  DuplicateMatchInfo,
  GuestPresence,
  PartyTheme,
  QueueEntry,
  RoomMetrics,
  RoomSettings,
  RoomState,
  SongRequestPayload,
} from '../src/types/karaoke.ts';

const VALID_THEMES: ReadonlySet<PartyTheme> = new Set([
  'classic',
  'birthday',
  'garden',
  'kpop',
  'rock',
]);

export function sanitizePartyTheme(value: unknown): PartyTheme {
  if (typeof value === 'string' && VALID_THEMES.has(value as PartyTheme)) {
    return value as PartyTheme;
  }
  return 'classic';
}

export function sanitizeFrameUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, 500);
  if (!trimmed) return undefined;
  // Allow same-origin relative paths (starting with single '/')
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

interface StoredRoom {
  code: string;
  hostToken: string;
  createdAt: number;
  settings: RoomSettings;
  entries: QueueEntry[];
  duoInvites: DuoInvite[];
  guests: GuestPresence[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'rooms.json');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map<string, StoredRoom>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadRoomsFromDisk(): void {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as StoredRoom[];
    if (!Array.isArray(parsed)) return;
    for (const room of parsed) {
      if (room && ROOM_CODE_REGEX.test(room.code) && typeof room.hostToken === 'string') {
        // Reset live online flags until sockets reconnect
        room.guests = (room.guests || []).map((g) => ({ ...g, isOnline: false }));
        room.duoInvites = Array.isArray(room.duoInvites) ? room.duoInvites : [];
        // Enforce locked room rules on loaded rooms
        room.settings.capMode = 'total_session';
        room.settings.duoMode = 'approval';
        room.settings.allowDuplicateSolos = true;
        room.settings.autoAdvance = true;
        room.settings.partyTheme = sanitizePartyTheme(room.settings.partyTheme);
        room.settings.customFrameUrl = sanitizeFrameUrl(room.settings.customFrameUrl);
        if (room.settings.partyStarted === undefined) {
          room.settings.partyStarted = room.entries.some(
            (e) => e.status === 'playing' || e.status === 'completed'
          );
        }
        rooms.set(room.code, room);
      }
    }
  } catch (err) {
    console.warn('Could not load saved rooms:', err instanceof Error ? err.message : String(err));
  }
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      ensureDataDir();
      // Keep only last 100 rooms to bound disk file size
      const list = Array.from(rooms.values())
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 100);
      const tmp = path.resolve(DATA_DIR, 'rooms.json.tmp');
      if (!tmp.startsWith(DATA_DIR + path.sep) || !DATA_FILE.startsWith(DATA_DIR + path.sep)) {
        return;
      }
      fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf-8');
      fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
      console.warn('Could not persist rooms:', err instanceof Error ? err.message : String(err));
    }
  }, 300);
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(5);
    for (let i = 0; i < 5; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function computeMetrics(room: StoredRoom): RoomMetrics {
  let playingSeconds = 0;
  let queuedSeconds = 0;
  let playedSeconds = 0;
  let queuedCount = 0;
  let duoCount = 0;

  for (const entry of room.entries) {
    if (entry.status === 'playing') {
      playingSeconds += entry.durationSeconds;
      if (getTotalPeople(entry.singers) >= 2) duoCount += 1;
    } else if (entry.status === 'queued') {
      queuedSeconds += entry.durationSeconds;
      queuedCount += 1;
      if (getTotalPeople(entry.singers) >= 2) duoCount += 1;
    } else {
      playedSeconds += entry.durationSeconds;
    }
  }

  const activeQueueSeconds = playingSeconds + queuedSeconds;
  // Party minutes always count passed songs + current queue
  const trackedSeconds = activeQueueSeconds + playedSeconds;
  const limitSeconds = Math.max(60, Math.round(room.settings.partyLimitMinutes * 60));
  const remainingSeconds = Math.max(0, limitSeconds - trackedSeconds);
  const percentUsed = Math.min(100, Math.round((trackedSeconds / limitSeconds) * 1000) / 10);

  return {
    activeQueueSeconds,
    playingSeconds,
    queuedSeconds,
    playedSeconds,
    trackedSeconds,
    limitSeconds,
    remainingSeconds,
    percentUsed,
    isQueueFull: trackedSeconds >= limitSeconds,
    queuedCount,
    duoCount,
  };
}

export function toPublicRoomState(room: StoredRoom): RoomState {
  return {
    code: room.code,
    createdAt: room.createdAt,
    settings: room.settings,
    entries: room.entries,
    duoInvites: room.duoInvites.filter((inv) => inv.status === 'pending'),
    guests: room.guests,
    metrics: computeMetrics(room),
  };
}

export function getRoom(code: string): StoredRoom | null {
  const normalized = code.trim().toUpperCase();
  if (!ROOM_CODE_REGEX.test(normalized)) return null;
  return rooms.get(normalized) ?? null;
}

export function verifyHostToken(code: string, token: string | undefined): boolean {
  const room = getRoom(code);
  if (!room || !token) return false;
  return safeEqualHex(room.hostToken, token.trim());
}

export function createRoom(input: {
  title?: string;
  partyLimitMinutes?: number;
  hostName?: string;
  partyTheme?: PartyTheme;
  customFrameUrl?: string;
  capMode?: CapMode;
  duoMode?: DuoMode;
}): { room: RoomState; hostToken: string; hostGuestId: string } {
  const code = generateRoomCode();
  const hostToken = crypto.randomBytes(24).toString('hex');
  const hostGuestId = `host_${crypto.randomBytes(8).toString('hex')}`;
  const title = sanitizeText(input.title, 60) || 'Karaoke Lounge';
  const rawLimit = Number(input.partyLimitMinutes);
  const partyLimitMinutes = Number.isFinite(rawLimit)
    ? Math.max(60, Math.min(480, Math.round(rawLimit)))
    : 120;
  const hostName = sanitizeText(input.hostName, 32) || 'Host';
  const partyTheme = sanitizePartyTheme(input.partyTheme);
  const customFrameUrl = sanitizeFrameUrl(input.customFrameUrl);
  const now = Date.now();

  const stored: StoredRoom = {
    code,
    hostToken,
    createdAt: now,
    settings: {
      title,
      partyLimitMinutes,
      partyTheme,
      customFrameUrl,
      partyStarted: false,
      capMode: 'total_session',
      duoMode: 'approval',
      allowDuplicateSolos: true,
      autoAdvance: true,
    },
    entries: [],
    duoInvites: [],
    guests: [
      {
        guestId: hostGuestId,
        name: hostName,
        isOnline: false,
        joinedAt: now,
        lastSeenAt: now,
        isHost: true,
      },
    ],
  };

  rooms.set(code, stored);
  schedulePersist();
  return {
    room: toPublicRoomState(stored),
    hostToken,
    hostGuestId,
  };
}

export function registerOrTouchGuest(
  code: string,
  nameRaw: string,
  existingGuestId?: string,
  isHost = false,
  partySizeRaw?: number,
  extraNamesRaw?: string
): { room: RoomState; guest: GuestPresence } | null {
  const room = getRoom(code);
  if (!room) return null;

  const cleanName = sanitizeText(nameRaw, 60) || (isHost ? 'Host' : 'Guest');
  const cleanPartySize = partySizeRaw !== undefined ? clampPartySize(partySizeRaw) : undefined;
  const cleanExtraNames = extraNamesRaw !== undefined ? sanitizeText(extraNamesRaw, 100) : undefined;
  const now = Date.now();

  let guest = existingGuestId
    ? room.guests.find((g) => g.guestId === existingGuestId)
    : undefined;

  if (!guest) {
    guest = {
      guestId: existingGuestId && existingGuestId.length <= 64 ? existingGuestId : `g_${crypto.randomBytes(8).toString('hex')}`,
      name: cleanName,
      partySize: cleanPartySize ?? 1,
      extraNames: cleanExtraNames || undefined,
      isOnline: false,
      joinedAt: now,
      lastSeenAt: now,
      isHost,
    };
    room.guests.push(guest);
  } else {
    guest.name = cleanName || guest.name;
    if (cleanPartySize !== undefined) guest.partySize = cleanPartySize;
    if (cleanExtraNames !== undefined) guest.extraNames = cleanExtraNames || undefined;
    guest.lastSeenAt = now;
    if (isHost) guest.isHost = true;
  }

  schedulePersist();
  return { room: toPublicRoomState(room), guest };
}

export function updateGuestProfile(
  code: string,
  guestIdRaw: string,
  patch: { name?: string; partySize?: number; extraNames?: string }
): { room: RoomState; guest: GuestPresence } | null {
  const room = getRoom(code);
  if (!room) return null;
  const guestId = sanitizeText(guestIdRaw, 64);
  const guest = room.guests.find((g) => g.guestId === guestId);
  if (!guest) return null;

  if (typeof patch.name === 'string') {
    const clean = sanitizeText(patch.name, 60);
    if (clean) guest.name = clean;
  }
  if (patch.partySize !== undefined) {
    guest.partySize = clampPartySize(patch.partySize);
  }
  if (typeof patch.extraNames === 'string') {
    const clean = sanitizeText(patch.extraNames, 100);
    guest.extraNames = clean || undefined;
  }
  guest.lastSeenAt = Date.now();
  schedulePersist();
  return { room: toPublicRoomState(room), guest };
}

export function setGuestOnlineStatus(code: string, guestId: string, online: boolean): RoomState | null {
  const room = getRoom(code);
  if (!room) return null;
  const guest = room.guests.find((g) => g.guestId === guestId);
  if (!guest) return null;
  guest.isOnline = online;
  guest.lastSeenAt = Date.now();
  return toPublicRoomState(room);
}

function findDuplicateEntry(
  room: StoredRoom,
  payload: { videoId: string; songTitle: string; artist: string; youtubeTitle?: string }
): DuplicateMatchInfo | null {
  const activeEntries = room.entries.filter((e) => e.status === 'playing' || e.status === 'queued');
  let cumulativeWait = 0;

  for (const entry of activeEntries) {
    const match = areSongsSame(entry, payload);
    if (match) {
      const queuePosition =
        entry.status === 'playing'
          ? 0
          : activeEntries.filter((e) => e.status === 'queued').findIndex((e) => e.id === entry.id) + 1;
      return {
        entry,
        queuePosition,
        estimatedWaitSeconds: entry.status === 'playing' ? 0 : cumulativeWait,
        matchReason: match,
      };
    }
    cumulativeWait += entry.durationSeconds;
  }
  return null;
}

export type AddSongResult =
  | { ok: true; room: RoomState; entry: QueueEntry }
  | { ok: false; reason: 'NOT_FOUND' | 'INVALID_INPUT' }
  | { ok: false; reason: 'ALREADY_IN_QUEUE'; message: string }
  | { ok: false; reason: 'DUPLICATE_FOUND'; duplicate: DuplicateMatchInfo; room: RoomState }
  | { ok: false; reason: 'QUEUE_FULL'; metrics: RoomMetrics; songDurationSeconds: number; message: string };

export function addSongRequest(code: string, payload: SongRequestPayload): AddSongResult {
  const room = getRoom(code);
  if (!room) return { ok: false, reason: 'NOT_FOUND' };

  const videoId = sanitizeText(payload.videoId, 16);
  const durationSeconds = Math.round(Number(payload.durationSeconds));
  const songTitle = sanitizeText(payload.songTitle, 120);
  const artist = sanitizeText(payload.artist, 100);
  const youtubeTitle = sanitizeText(payload.youtubeTitle, 160) || songTitle;
  const channel = sanitizeText(payload.channel, 80) || 'YouTube';
  const guestId = sanitizeText(payload.guestId, 64);
  const guestName = sanitizeText(payload.guestName, 60) || 'Guest';
  const partySize = clampPartySize(payload.partySize ?? 1);
  const extraNames = sanitizeText(payload.extraNames, 100) || undefined;

  if (
    !YOUTUBE_ID_REGEX.test(videoId) ||
    !songTitle ||
    !guestId ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 15 ||
    durationSeconds > 14400
  ) {
    return { ok: false, reason: 'INVALID_INPUT' };
  }

  // Ensure guest is registered in roster
  if (!room.guests.some((g) => g.guestId === guestId)) {
    room.guests.push({
      guestId,
      name: guestName,
      isOnline: true,
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
    });
  }

  // 0. Enforce one entry per song per participant (cannot submit the same song twice yourself)
  const existingMine = room.entries.find(
    (e) =>
      (e.status === 'playing' || e.status === 'queued') &&
      e.singers.some((s) => s.guestId === guestId) &&
      areSongsSame(e, { videoId, songTitle, artist, youtubeTitle }) !== null
  );
  if (existingMine) {
    return {
      ok: false,
      reason: 'ALREADY_IN_QUEUE',
      message: `You already have "${existingMine.songTitle}" in the queue (one entry per song per participant).`,
    };
  }

  // 1. Check duplicate picked by another participant BEFORE cap check so they can request to merge even when full!
  if (!payload.forceSeparate) {
    const duplicate = findDuplicateEntry(room, { videoId, songTitle, artist, youtubeTitle });
    if (duplicate) {
      return {
        ok: false,
        reason: 'DUPLICATE_FOUND',
        duplicate,
        room: toPublicRoomState(room),
      };
    }
  }

  // 2. Enforce authoritative party time limit
  const metrics = computeMetrics(room);
  if (metrics.isQueueFull) {
    return {
      ok: false,
      reason: 'QUEUE_FULL',
      metrics,
      songDurationSeconds: durationSeconds,
      message: `Queue is full at ${room.settings.partyLimitMinutes} minutes total party time (passed songs + current queue). Remove a queued song, raise the limit, or join an existing song as a duo/group.`,
    };
  }
  if (metrics.trackedSeconds + durationSeconds > metrics.limitSeconds) {
    const remainingMins = Math.floor(metrics.remainingSeconds / 60);
    const remainingSecs = metrics.remainingSeconds % 60;
    return {
      ok: false,
      reason: 'QUEUE_FULL',
      metrics,
      songDurationSeconds: durationSeconds,
      message: `This song exceeds the remaining party time (${remainingMins}:${String(remainingSecs).padStart(2, '0')} left of ${room.settings.partyLimitMinutes}:00). Pick a shorter track, remove a queued song, or join an existing song as a duo/group.`,
    };
  }

  const now = Date.now();
  const entry: QueueEntry = {
    id: `song_${crypto.randomBytes(6).toString('hex')}`,
    videoId,
    youtubeTitle,
    channel,
    songTitle,
    artist,
    normalizedKey: buildNormalizedSongKey(songTitle, artist),
    durationSeconds,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    singers: [{ guestId, name: guestName, partySize, extraNames, joinedAt: now }],
    status: 'queued',
    requestedAt: now,
    startedAt: undefined,
  };

  room.entries.push(entry);
  schedulePersist();
  return { ok: true, room: toPublicRoomState(room), entry };
}

export type DuoMergeResult =
  | { ok: true; mode: 'merged'; room: RoomState; entry: QueueEntry; alreadyIn: boolean }
  | { ok: true; mode: 'invited'; room: RoomState; invite: DuoInvite; entry: QueueEntry }
  | { ok: false; reason: 'NOT_FOUND' | 'INVALID_INPUT' | 'COMPLETED' };

export function mergeOrInviteDuo(
  code: string,
  entryId: string,
  guestIdRaw: string,
  guestNameRaw: string,
  forceInstant = false,
  partySizeRaw?: number,
  extraNamesRaw?: string
): DuoMergeResult {
  const room = getRoom(code);
  if (!room) return { ok: false, reason: 'NOT_FOUND' };

  const entry = room.entries.find((e) => e.id === entryId);
  if (!entry) return { ok: false, reason: 'NOT_FOUND' };
  if (entry.status === 'completed') return { ok: false, reason: 'COMPLETED' };

  const guestId = sanitizeText(guestIdRaw, 64);
  const guestName = sanitizeText(guestNameRaw, 60) || 'Guest';
  const partySize = clampPartySize(partySizeRaw ?? 1);
  const extraNames = sanitizeText(extraNamesRaw, 100) || undefined;
  if (!guestId) return { ok: false, reason: 'INVALID_INPUT' };

  if (entry.singers.some((s) => s.guestId === guestId)) {
    return { ok: true, mode: 'merged', room: toPublicRoomState(room), entry, alreadyIn: true };
  }

  // Ensure guest is in roster
  if (!room.guests.some((g) => g.guestId === guestId)) {
    room.guests.push({
      guestId,
      name: guestName,
      partySize,
      extraNames,
      isOnline: true,
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
    });
  }

  // Always require mutual consent: send a pending invite to the existing singer(s).
  // Both sides must say yes before merging.
  const existingInvite = room.duoInvites.find(
    (i) => i.entryId === entry.id && i.fromGuestId === guestId && i.status === 'pending'
  );
  if (existingInvite) {
    return { ok: true, mode: 'invited', room: toPublicRoomState(room), invite: existingInvite, entry };
  }

  const invite: DuoInvite = {
    id: `duo_${crypto.randomBytes(6).toString('hex')}`,
    entryId: entry.id,
    songTitle: entry.songTitle,
    artist: entry.artist,
    fromGuestId: guestId,
    fromGuestName: guestName,
    fromPartySize: partySize,
    fromExtraNames: extraNames,
    toGuestIds: entry.singers.map((s) => s.guestId),
    status: 'pending',
    createdAt: Date.now(),
  };
  room.duoInvites.push(invite);
  schedulePersist();
  return { ok: true, mode: 'invited', room: toPublicRoomState(room), invite, entry };
}

export function respondToDuoInvite(
  code: string,
  inviteId: string,
  actorGuestId: string,
  accept: boolean,
  _isHost: boolean
): { ok: true; room: RoomState; invite: DuoInvite; entry?: QueueEntry } | { ok: false; reason: 'NOT_FOUND' | 'FORBIDDEN' } {
  const room = getRoom(code);
  if (!room) return { ok: false, reason: 'NOT_FOUND' };

  const invite = room.duoInvites.find((i) => i.id === inviteId);
  if (!invite || invite.status !== 'pending') return { ok: false, reason: 'NOT_FOUND' };

  // Both people must agree — only the singer(s) on the existing song can respond
  if (!invite.toGuestIds.includes(actorGuestId)) {
    return { ok: false, reason: 'FORBIDDEN' };
  }

  invite.status = accept ? 'accepted' : 'declined';
  const entry = room.entries.find((e) => e.id === invite.entryId);

  if (accept && entry && entry.status !== 'completed') {
    if (!entry.singers.some((s) => s.guestId === invite.fromGuestId)) {
      entry.singers.push({
        guestId: invite.fromGuestId,
        name: invite.fromGuestName,
        partySize: clampPartySize(invite.fromPartySize ?? 1),
        extraNames: invite.fromExtraNames,
        joinedAt: Date.now(),
      });
      entry.wasMerged = true;
    }
  }

  schedulePersist();
  return { ok: true, room: toPublicRoomState(room), invite, entry };
}

export function leaveDuoOrRemoveEntry(
  code: string,
  entryId: string,
  actorGuestId: string,
  isHost: boolean
): { ok: true; room: RoomState } | { ok: false; reason: 'NOT_FOUND' | 'FORBIDDEN' } {
  const room = getRoom(code);
  if (!room) return { ok: false, reason: 'NOT_FOUND' };

  const idx = room.entries.findIndex((e) => e.id === entryId);
  if (idx === -1) return { ok: false, reason: 'NOT_FOUND' };
  const entry = room.entries[idx];

  if (!isHost) {
    const singerIdx = entry.singers.findIndex((s) => s.guestId === actorGuestId);
    if (singerIdx === -1) return { ok: false, reason: 'FORBIDDEN' };
    if (entry.singers.length > 1) {
      // Guest just steps out of the duo instead of deleting everyone's song
      entry.singers.splice(singerIdx, 1);
      schedulePersist();
      return { ok: true, room: toPublicRoomState(room) };
    }
  }

  const wasPlaying = entry.status === 'playing';
  room.entries.splice(idx, 1);
  // Cancel pending invites on removed song
  for (const inv of room.duoInvites) {
    if (inv.entryId === entryId && inv.status === 'pending') inv.status = 'declined';
  }
  if (wasPlaying) {
    const nextQueued = room.entries.find((e) => e.status === 'queued');
    if (nextQueued) {
      nextQueued.status = 'playing';
      nextQueued.startedAt = Date.now();
    }
  }
  schedulePersist();
  return { ok: true, room: toPublicRoomState(room) };
}

export function advanceStage(code: string): RoomState | null {
  const room = getRoom(code);
  if (!room) return null;

  const current = room.entries.find((e) => e.status === 'playing');
  if (current) {
    current.status = 'completed';
    current.completedAt = Date.now();
  }

  const next = room.entries.find((e) => e.status === 'queued');
  if (next) {
    next.status = 'playing';
    next.startedAt = Date.now();
    room.settings.partyStarted = true;
  }
  schedulePersist();
  return toPublicRoomState(room);
}

export function playSpecificEntry(code: string, entryId: string): RoomState | null {
  const room = getRoom(code);
  if (!room) return null;

  const target = room.entries.find((e) => e.id === entryId);
  if (!target) return null;

  const current = room.entries.find((e) => e.status === 'playing');
  if (current && current.id !== target.id) {
    current.status = 'completed';
    current.completedAt = Date.now();
  }

  target.status = 'playing';
  target.startedAt = Date.now();
  room.settings.partyStarted = true;
  schedulePersist();
  return toPublicRoomState(room);
}

export function moveQueueEntry(code: string, entryId: string, direction: 'up' | 'down'): RoomState | null {
  const room = getRoom(code);
  if (!room) return null;

  const queuedIndices: number[] = [];
  room.entries.forEach((e, idx) => {
    if (e.status === 'queued') queuedIndices.push(idx);
  });

  const pos = queuedIndices.findIndex((i) => room.entries[i].id === entryId);
  if (pos === -1) return toPublicRoomState(room);

  const swapPos = direction === 'up' ? pos - 1 : pos + 1;
  if (swapPos < 0 || swapPos >= queuedIndices.length) return toPublicRoomState(room);

  const idxA = queuedIndices[pos];
  const idxB = queuedIndices[swapPos];
  const tmp = room.entries[idxA];
  room.entries[idxA] = room.entries[idxB];
  room.entries[idxB] = tmp;

  schedulePersist();
  return toPublicRoomState(room);
}

export function swapEntryVideo(
  code: string,
  entryId: string,
  video: { videoId: string; title: string; channel: string; durationSeconds: number }
): { ok: true; room: RoomState } | { ok: false; message: string } {
  const room = getRoom(code);
  if (!room) return { ok: false, message: 'Room not found' };
  const entry = room.entries.find((e) => e.id === entryId);
  if (!entry) return { ok: false, message: 'Song not found' };
  if (!YOUTUBE_ID_REGEX.test(video.videoId)) return { ok: false, message: 'Invalid video ID' };

  const newDuration = Math.max(15, Math.min(3600, Math.round(video.durationSeconds)));
  const metrics = computeMetrics(room);
  const delta = newDuration - entry.durationSeconds;
  if (entry.status !== 'completed' && delta > 0 && metrics.trackedSeconds + delta > metrics.limitSeconds) {
    return {
      ok: false,
      message: `Alternate video is longer and would exceed the ${room.settings.partyLimitMinutes}-minute party limit.`,
    };
  }

  entry.videoId = video.videoId;
  entry.youtubeTitle = sanitizeText(video.title, 160) || entry.youtubeTitle;
  entry.channel = sanitizeText(video.channel, 80) || entry.channel;
  entry.durationSeconds = newDuration;
  entry.thumbnail = `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`;

  schedulePersist();
  return { ok: true, room: toPublicRoomState(room) };
}

export function updateRoomSettings(
  code: string,
  patch: Partial<RoomSettings>
): RoomState | null {
  const room = getRoom(code);
  if (!room) return null;

  if (typeof patch.title === 'string') {
    const clean = sanitizeText(patch.title, 60);
    if (clean) room.settings.title = clean;
  }
  if (patch.partyLimitMinutes !== undefined) {
    const num = Number(patch.partyLimitMinutes);
    if (Number.isFinite(num)) {
      room.settings.partyLimitMinutes = Math.max(60, Math.min(480, Math.round(num)));
    }
  }
  if (patch.partyTheme !== undefined && !room.settings.partyStarted) {
    room.settings.partyTheme = sanitizePartyTheme(patch.partyTheme);
  }
  if ('customFrameUrl' in patch) {
    room.settings.customFrameUrl = sanitizeFrameUrl(patch.customFrameUrl);
  }
  // Locked rules: always passed + queue, mutual consent duo merge, one entry per song per participant, always auto-advance
  room.settings.capMode = 'total_session';
  room.settings.duoMode = 'approval';
  room.settings.allowDuplicateSolos = true;
  room.settings.autoAdvance = true;

  schedulePersist();
  return toPublicRoomState(room);
}

export function clearQueueEntries(code: string, scope: 'queued' | 'completed' | 'all'): RoomState | null {
  const room = getRoom(code);
  if (!room) return null;

  if (scope === 'completed') {
    room.entries = room.entries.filter((e) => e.status !== 'completed');
  } else if (scope === 'queued') {
    room.entries = room.entries.filter((e) => e.status !== 'queued');
    room.duoInvites = room.duoInvites.filter((i) =>
      room.entries.some((e) => e.id === i.entryId && e.status === 'playing')
    );
  } else {
    room.entries = [];
    room.duoInvites = [];
  }

  schedulePersist();
  return toPublicRoomState(room);
}
