import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ROOM_CODE_REGEX,
  YOUTUBE_ID_REGEX,
  formatSingers,
  getGroupLabel,
  getTotalPeople,
} from './src/types/karaoke.ts';
import type { PartyTheme, RoomNotice, RoomState } from './src/types/karaoke.ts';
import {
  addSongRequest,
  advanceStage,
  clearQueueEntries,
  createRoom,
  getRoom,
  leaveDuoOrRemoveEntry,
  loadRoomsFromDisk,
  mergeOrInviteDuo,
  moveQueueEntry,
  playSpecificEntry,
  registerOrTouchGuest,
  respondToDuoInvite,
  sanitizeText,
  setGuestOnlineStatus,
  swapEntryVideo,
  toPublicRoomState,
  updateGuestProfile,
  updateRoomSettings,
  verifyHostToken,
} from './server/store.ts';
import {
  checkSearchRateLimit,
  lookupYouTubeVideo,
  searchKaraokeVideos,
} from './server/youtube.ts';

interface LiveClient {
  ws: WebSocket;
  roomCode: string;
  guestId: string;
  isHost: boolean;
  isAlive: boolean;
}

loadRoomsFromDisk();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const roomSockets = new Map<string, Set<LiveClient>>();

function getBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function broadcastToRoom(code: string, payload: unknown): void {
  const set = roomSockets.get(code.toUpperCase());
  if (!set) return;
  const data = JSON.stringify(payload);
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(data);
    }
  }
}

function emitRoomState(code: string, state: RoomState, notice?: RoomNotice): void {
  broadcastToRoom(code, { type: 'room:state', state });
  if (notice) {
    broadcastToRoom(code, { type: 'room:notice', notice });
  }
}

function makeNotice(
  kind: RoomNotice['kind'],
  message: string,
  extra?: { entryId?: string; undoSplitGuestId?: string }
): RoomNotice {
  return {
    id: `n_${crypto.randomBytes(4).toString('hex')}`,
    kind,
    message,
    createdAt: Date.now(),
    ...extra,
  };
}

function countOnlineConnections(code: string, guestId: string): number {
  const set = roomSockets.get(code);
  if (!set) return 0;
  let count = 0;
  for (const c of set) {
    if (c.guestId === guestId && c.ws.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

wss.on('connection', (ws) => {
  let client: LiveClient | null = null;

  ws.on('pong', () => {
    if (client) client.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as {
        type?: string;
        code?: string;
        guestId?: string;
        name?: string;
        hostToken?: string;
      };

      if (msg.type === 'room:subscribe' && typeof msg.code === 'string') {
        const code = msg.code.trim().toUpperCase();
        if (!ROOM_CODE_REGEX.test(code)) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid room code.' }));
          return;
        }
        const existing = getRoom(code);
        if (!existing) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room not found.' }));
          return;
        }

        // Remove from previous room if re-subscribing
        if (client) {
          const prevSet = roomSockets.get(client.roomCode);
          prevSet?.delete(client);
        }

        const isHost = verifyHostToken(code, msg.hostToken);
        const guestId = sanitizeText(msg.guestId, 64) || `g_${crypto.randomBytes(6).toString('hex')}`;
        const guestName = sanitizeText(msg.name, 32) || (isHost ? 'Host' : 'Guest');

        registerOrTouchGuest(code, guestName, guestId, isHost);

        client = {
          ws,
          roomCode: code,
          guestId,
          isHost,
          isAlive: true,
        };
        let set = roomSockets.get(code);
        if (!set) {
          set = new Set();
          roomSockets.set(code, set);
        }
        set.add(client);

        const updatedState = setGuestOnlineStatus(code, guestId, true) ?? toPublicRoomState(existing);
        ws.send(JSON.stringify({ type: 'room:state', state: updatedState, guestId, isHost }));
        broadcastToRoom(code, { type: 'presence:update', guests: updatedState.guests });
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', () => {
    if (!client) return;
    const { roomCode, guestId } = client;
    const set = roomSockets.get(roomCode);
    set?.delete(client);
    if (set && set.size === 0) roomSockets.delete(roomCode);
    if (countOnlineConnections(roomCode, guestId) === 0) {
      const updatedState = setGuestOnlineStatus(roomCode, guestId, false);
      if (updatedState) {
        broadcastToRoom(roomCode, { type: 'presence:update', guests: updatedState.guests });
      }
    }
    client = null;
  });
});

// Keep-alive heartbeat to clear dead sockets cleanly
const heartbeat = setInterval(() => {
  for (const set of roomSockets.values()) {
    for (const c of set) {
      if (!c.isAlive) {
        c.ws.terminate();
        set.delete(c);
        continue;
      }
      c.isAlive = false;
      c.ws.ping();
    }
  }
}, 30_000);

server.on('close', () => clearInterval(heartbeat));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// YouTube karaoke search
app.get('/api/youtube/search', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const includeAll = req.query.all === '1';
  if (!query.trim()) {
    res.json({ results: [] });
    return;
  }
  const ip = req.ip || req.socket.remoteAddress || 'local';
  if (!checkSearchRateLimit(ip)) {
    res.status(429).json({ error: 'Too many searches right now. Please wait a moment.' });
    return;
  }
  try {
    const results = await searchKaraokeVideos(query, includeAll);
    res.json({ results });
  } catch (err) {
    console.error('YouTube search failed:', err instanceof Error ? err.message : String(err));
    res.status(502).json({ error: 'Could not search YouTube right now. Try again or paste a YouTube URL.' });
  }
});

// YouTube single video duration & metadata lookup
app.get('/api/youtube/lookup', async (req, res) => {
  const input = typeof req.query.url === 'string' ? req.query.url : '';
  if (!input.trim()) {
    res.status(400).json({ error: 'Provide a YouTube URL or video ID.' });
    return;
  }
  try {
    const video = await lookupYouTubeVideo(input);
    if (!video) {
      res.status(404).json({ error: 'Could not load that YouTube video.' });
      return;
    }
    res.json({ video });
  } catch {
    res.status(502).json({ error: 'Failed to inspect YouTube video.' });
  }
});

// Create a karaoke room
app.post('/api/rooms', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const created = createRoom({
    title: typeof body.title === 'string' ? body.title : undefined,
    partyLimitMinutes: body.partyLimitMinutes !== undefined ? Number(body.partyLimitMinutes) : 120,
    hostName: typeof body.hostName === 'string' ? body.hostName : undefined,
    partyTheme: typeof body.partyTheme === 'string' ? (body.partyTheme as PartyTheme) : 'classic',
    customFrameUrl: typeof body.customFrameUrl === 'string' ? body.customFrameUrl : undefined,
    capMode: 'total_session',
    duoMode: 'approval',
  });
  res.status(201).json(created);
});

// Fetch room state
app.get('/api/rooms/:code', (req, res) => {
  const room = getRoom(req.params.code);
  if (!room) {
    res.status(404).json({ error: 'Room not found. Double-check the room code.' });
    return;
  }
  const token = getBearerToken(req);
  const isHost = verifyHostToken(room.code, token);
  res.json({ room: toPublicRoomState(room), isHost });
});

// Join a room as guest
app.post('/api/rooms/:code/join', (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const name = sanitizeText(body.name, 60);
  if (!name) {
    res.status(400).json({ error: 'Enter your name to join the room.' });
    return;
  }
  const result = registerOrTouchGuest(
    code,
    name,
    typeof body.guestId === 'string' ? body.guestId : undefined,
    false,
    body.partySize !== undefined ? Number(body.partySize) : 1,
    typeof body.extraNames === 'string' ? body.extraNames : undefined
  );
  if (!result) {
    res.status(404).json({ error: 'Room not found. Check the code with your host.' });
    return;
  }
  emitRoomState(code, result.room);
  res.json(result);
});

// Update guest default group size / co-singer names
app.patch('/api/rooms/:code/guest/profile', (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const guestId = sanitizeText(body.guestId, 64);
  if (!guestId) {
    res.status(400).json({ error: 'Missing guest ID.' });
    return;
  }
  const result = updateGuestProfile(code, guestId, {
    name: typeof body.name === 'string' ? body.name : undefined,
    partySize: body.partySize !== undefined ? Number(body.partySize) : undefined,
    extraNames: typeof body.extraNames === 'string' ? body.extraNames : undefined,
  });
  if (!result) {
    res.status(404).json({ error: 'Guest or room not found.' });
    return;
  }
  emitRoomState(code, result.room);
  res.json(result);
});

// Add a song request
app.post('/api/rooms/:code/requests', async (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const videoId = sanitizeText(body.videoId, 16);

  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    res.status(400).json({ error: 'Invalid YouTube video ID.' });
    return;
  }

  // Authoritatively verify video duration on the server (hits search cache for 0ms)
  const verified = await lookupYouTubeVideo(videoId);
  const durationSeconds = verified ? verified.durationSeconds : Math.round(Number(body.durationSeconds));
  const youtubeTitle = verified?.title || sanitizeText(body.youtubeTitle, 160);
  const channel = verified?.channel || sanitizeText(body.channel, 80);

  if (!Number.isFinite(durationSeconds) || durationSeconds < 15 || durationSeconds > 14400) {
    res.status(400).json({ error: 'Could not verify video duration.' });
    return;
  }

  const outcome = addSongRequest(code, {
    guestId: sanitizeText(body.guestId, 64),
    guestName: sanitizeText(body.guestName, 60),
    partySize: body.partySize !== undefined ? Number(body.partySize) : 1,
    extraNames: typeof body.extraNames === 'string' ? body.extraNames : undefined,
    videoId,
    youtubeTitle: youtubeTitle || sanitizeText(body.songTitle, 120),
    channel: channel || 'YouTube',
    songTitle: sanitizeText(body.songTitle, 120),
    artist: sanitizeText(body.artist, 100),
    durationSeconds,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    forceSeparate: Boolean(body.forceSeparate),
  });

  if (!outcome.ok) {
    if (outcome.reason === 'NOT_FOUND') {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    if (outcome.reason === 'ALREADY_IN_QUEUE') {
      res.status(409).json({
        code: 'ALREADY_IN_QUEUE',
        message: outcome.message,
      });
      return;
    }
    if (outcome.reason === 'DUPLICATE_FOUND') {
      res.status(409).json({
        code: 'DUPLICATE_FOUND',
        duplicate: outcome.duplicate,
        room: outcome.room,
      });
      return;
    }
    if (outcome.reason === 'QUEUE_FULL') {
      res.status(409).json({
        code: 'QUEUE_FULL',
        message: outcome.message,
        metrics: outcome.metrics,
      });
      return;
    }
    res.status(400).json({ error: 'Could not add song. Please check the fields.' });
    return;
  }

  const notice = makeNotice(
    'info',
    `${sanitizeText(body.guestName, 60) || 'Guest'} added "${outcome.entry.songTitle}"`,
    { entryId: outcome.entry.id }
  );
  emitRoomState(code, outcome.room, notice);
  res.status(201).json({ room: outcome.room, entry: outcome.entry });
});

// Merge into existing song as a Duo (or send duo invite in approval mode)
app.post('/api/rooms/:code/requests/:entryId/merge-duo', (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const outcome = mergeOrInviteDuo(
    code,
    req.params.entryId,
    sanitizeText(body.guestId, 64),
    sanitizeText(body.guestName, 60),
    false,
    body.partySize !== undefined ? Number(body.partySize) : 1,
    typeof body.extraNames === 'string' ? body.extraNames : undefined
  );

  if (!outcome.ok) {
    if (outcome.reason === 'COMPLETED') {
      res.status(409).json({ error: 'That song has already finished.' });
      return;
    }
    res.status(404).json({ error: 'Song not found.' });
    return;
  }

  if (outcome.mode === 'invited') {
    const notice = makeNotice(
      'duo',
      `${outcome.invite.fromGuestName} asked to merge into "${outcome.entry.songTitle}" — waiting for approval`,
      { entryId: outcome.entry.id }
    );
    emitRoomState(code, outcome.room, notice);
    res.json(outcome);
    return;
  }

  const notice = outcome.alreadyIn
    ? undefined
    : makeNotice(
        'duo',
        `${getGroupLabel(getTotalPeople(outcome.entry.singers))} formed on "${outcome.entry.songTitle}": ${formatSingers(outcome.entry.singers)}`,
        { entryId: outcome.entry.id, undoSplitGuestId: sanitizeText(body.guestId, 64) }
      );
  emitRoomState(code, outcome.room, notice);
  res.json(outcome);
});

// Respond to pending duo invite
app.post('/api/rooms/:code/duo-invites/:inviteId/respond', (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const isHost = verifyHostToken(code, getBearerToken(req));
  const outcome = respondToDuoInvite(
    code,
    req.params.inviteId,
    sanitizeText(body.guestId, 64),
    Boolean(body.accept),
    isHost
  );

  if (!outcome.ok) {
    res.status(outcome.reason === 'FORBIDDEN' ? 403 : 404).json({
      error: outcome.reason === 'FORBIDDEN' ? 'Only the original singer or host can respond.' : 'Invite not found.',
    });
    return;
  }

  const mergedLabel = outcome.entry ? getGroupLabel(getTotalPeople(outcome.entry.singers)) : 'Duo';
  const msg = outcome.invite.status === 'accepted'
    ? `${mergedLabel} formed for "${outcome.invite.songTitle}" — both picked the same song!`
    : `${outcome.invite.fromGuestName}'s merge request for "${outcome.invite.songTitle}" was declined`;
  emitRoomState(code, outcome.room, makeNotice('duo', msg, { entryId: outcome.invite.entryId }));
  res.json(outcome);
});

// Remove song or leave duo (guest can remove own / leave duo; host can remove any)
app.delete('/api/rooms/:code/requests/:entryId', (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const isHost = verifyHostToken(code, getBearerToken(req));
  const guestId = typeof req.query.guestId === 'string' ? req.query.guestId : '';
  const outcome = leaveDuoOrRemoveEntry(code, req.params.entryId, guestId, isHost);

  if (!outcome.ok) {
    res.status(outcome.reason === 'FORBIDDEN' ? 403 : 404).json({
      error: outcome.reason === 'FORBIDDEN' ? 'Only the singer or host can remove this song.' : 'Song not found.',
    });
    return;
  }

  emitRoomState(code, outcome.room);
  res.json({ room: outcome.room });
});

// Host-only middleware helper
function requireHost(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const code = req.params.code.trim().toUpperCase();
  if (!getRoom(code)) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  if (!verifyHostToken(code, getBearerToken(req))) {
    res.status(403).json({ error: 'Host authorization required.' });
    return;
  }
  next();
}

// Host: advance to next song
app.post('/api/rooms/:code/host/next', requireHost, (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const room = advanceStage(code);
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  const nowPlaying = room.entries.find((e) => e.status === 'playing');
  emitRoomState(
    code,
    room,
    nowPlaying
      ? makeNotice('info', `Now singing: "${nowPlaying.songTitle}" — ${formatSingers(nowPlaying.singers)}`)
      : makeNotice('info', 'Stage is clear — waiting for the next song.')
  );
  res.json({ room });
});

// Host: play specific song immediately
app.post('/api/rooms/:code/host/play/:entryId', requireHost, (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const room = playSpecificEntry(code, req.params.entryId);
  if (!room) {
    res.status(404).json({ error: 'Song not found.' });
    return;
  }
  emitRoomState(code, room);
  res.json({ room });
});

// Host: move queued song up/down
app.post('/api/rooms/:code/host/move/:entryId', requireHost, (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const dir = req.body?.direction === 'up' ? 'up' : 'down';
  const room = moveQueueEntry(code, req.params.entryId, dir);
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  emitRoomState(code, room);
  res.json({ room });
});

// Host: swap YouTube video for a queued/playing entry (if embed fails)
app.post('/api/rooms/:code/host/swap-video/:entryId', requireHost, async (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const videoId = sanitizeText(body.videoId, 16);
  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    res.status(400).json({ error: 'Invalid YouTube video ID.' });
    return;
  }
  let durationSeconds = Math.round(Number(body.durationSeconds));
  let title = sanitizeText(body.title, 160);
  let channel = sanitizeText(body.channel, 80);

  if (!Number.isFinite(durationSeconds) || durationSeconds < 15) {
    const info = await lookupYouTubeVideo(videoId);
    if (!info) {
      res.status(400).json({ error: 'Could not verify alternate video.' });
      return;
    }
    durationSeconds = info.durationSeconds;
    title = title || info.title;
    channel = channel || info.channel;
  }

  const outcome = swapEntryVideo(code, req.params.entryId, {
    videoId,
    title,
    channel,
    durationSeconds,
  });
  if (!outcome.ok) {
    res.status(409).json({ error: outcome.message });
    return;
  }
  emitRoomState(code, outcome.room, makeNotice('info', 'Karaoke video updated.'));
  res.json({ room: outcome.room });
});

// Host: update room settings
app.patch('/api/rooms/:code/host/settings', requireHost, (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const room = updateRoomSettings(code, body);
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  emitRoomState(code, room, makeNotice('info', 'Room settings updated.'));
  res.json({ room });
});

// Host: clear queue items
app.post('/api/rooms/:code/host/clear', requireHost, (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const scope = req.body?.scope === 'completed' || req.body?.scope === 'all' ? req.body.scope : 'queued';
  const room = clearQueueEntries(code, scope);
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  emitRoomState(code, room, makeNotice('info', 'Queue updated.'));
  res.json({ room });
});

// Vite dev middleware OR static dist serving
async function start(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`Karaoke My Party server listening on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Karaoke My Party server:', err);
  process.exit(1);
});
