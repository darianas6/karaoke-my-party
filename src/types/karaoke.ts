export type CapMode = 'active_queue' | 'total_session';
export type DuoMode = 'instant' | 'approval';
export type EntryStatus = 'playing' | 'queued' | 'completed';
export type PartyTheme = 'classic' | 'birthday' | 'garden' | 'kpop' | 'rock';

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  durationSeconds: number;
  durationText: string;
  thumbnail: string;
  views: number;
  parsedSongTitle: string;
  parsedArtist: string;
  normalizedKey: string;
  isKaraokeLikely: boolean;
  embeddable?: boolean;
}

export interface Singer {
  guestId: string;
  name: string;
  partySize?: number;
  extraNames?: string;
  joinedAt: number;
}

export interface QueueEntry {
  id: string;
  videoId: string;
  youtubeTitle: string;
  channel: string;
  songTitle: string;
  artist: string;
  normalizedKey: string;
  durationSeconds: number;
  thumbnail: string;
  singers: Singer[];
  status: EntryStatus;
  wasMerged?: boolean;
  requestedAt: number;
  startedAt?: number;
  completedAt?: number;
}

export interface DuoInvite {
  id: string;
  entryId: string;
  songTitle: string;
  artist: string;
  fromGuestId: string;
  fromGuestName: string;
  fromPartySize?: number;
  fromExtraNames?: string;
  toGuestIds: string[];
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface GuestPresence {
  guestId: string;
  name: string;
  partySize?: number;
  extraNames?: string;
  isOnline: boolean;
  joinedAt: number;
  lastSeenAt: number;
  isHost?: boolean;
}

export interface RoomSettings {
  title: string;
  partyLimitMinutes: number;
  partyTheme: PartyTheme;
  customFrameUrl?: string;
  partyStarted?: boolean;
  capMode: CapMode;
  duoMode: DuoMode;
  allowDuplicateSolos: boolean;
  autoAdvance: boolean;
}

export interface RoomMetrics {
  activeQueueSeconds: number;
  playingSeconds: number;
  queuedSeconds: number;
  playedSeconds: number;
  trackedSeconds: number;
  limitSeconds: number;
  remainingSeconds: number;
  percentUsed: number;
  isQueueFull: boolean;
  queuedCount: number;
  duoCount: number;
}

export interface RoomState {
  code: string;
  createdAt: number;
  settings: RoomSettings;
  entries: QueueEntry[];
  duoInvites: DuoInvite[];
  guests: GuestPresence[];
  metrics: RoomMetrics;
}

export interface SongRequestPayload {
  guestId: string;
  guestName: string;
  partySize?: number;
  extraNames?: string;
  videoId: string;
  youtubeTitle: string;
  channel: string;
  songTitle: string;
  artist: string;
  durationSeconds: number;
  thumbnail: string;
  forceSeparate?: boolean;
}

export interface DuplicateMatchInfo {
  entry: QueueEntry;
  queuePosition: number;
  estimatedWaitSeconds: number;
  matchReason: 'same_video' | 'same_song';
}

export interface RoomNotice {
  id: string;
  kind: 'info' | 'duo' | 'warning' | 'error';
  message: string;
  entryId?: string;
  createdAt: number;
  undoSplitGuestId?: string;
}

export const ROOM_CODE_REGEX = /^[A-Z0-9]{4,8}$/;
export const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const NOISE_WORDS = new Set([
  'karaoke',
  'version',
  'lyrics',
  'lyric',
  'with',
  'without',
  'vocals',
  'vocal',
  'instrumental',
  'sing',
  'king',
  'karafun',
  'starlight',
  'cckaraoke',
  'zoom',
  'acoustic',
  'hd',
  'hq',
  '4k',
  'official',
  'video',
  'audio',
  'backing',
  'track',
  'guide',
  'melody',
  'no',
  'lower',
  'key',
  'higher',
  'male',
  'female',
  'duet',
  'cover',
  'style',
  'of',
  'by',
  'the',
  'and',
  'feat',
  'ft',
  'in',
  'a',
  'an',
  'as',
  'made',
  'famous',
  'on',
  'screen',
  'singalong',
  'sing-along',
  'plus',
  'original',
  'sound',
  'hd720',
  '1080p',
]);

export function cleanKaraokeTitle(rawTitle: string, channel = ''): {
  songTitle: string;
  artist: string;
} {
  let cleaned = rawTitle
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*(karaoke|lyric|instrumental|version|vocals|vocal|key|hd|hq|4k|audio|video|backing|melody|made famous|in the style|sing along|sing-along|male|female|duet|cover|official)[^)]*\)/gi, ' ')
    .replace(/\b(karaoke|with lyrics|lyric video|instrumental|no vocals|backing track|guide melody|sing king|karafun|made famous by|in the style of|official video|official audio|hd|4k)\b/gi, ' ')
    .replace(/\|.*$/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:\s]+|[-–—:\s]+$/g, '')
    .trim();

  if (!cleaned) {
    cleaned = rawTitle.trim();
  }

  // Common pattern: "Song Title by Artist"
  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    return {
      songTitle: byMatch[1].trim(),
      artist: byMatch[2].replace(/[-–—:\s]+$/g, '').trim(),
    };
  }

  // Common YouTube pattern: "Artist - Song Title"
  const dashParts = cleaned.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
  if (dashParts.length >= 2) {
    return {
      artist: dashParts[0],
      songTitle: dashParts.slice(1).join(' - '),
    };
  }

  return {
    songTitle: cleaned,
    artist: channel ? channel.replace(/\b(karaoke|music|sing king|karafun)\b/gi, '').trim() : '',
  };
}

export function normalizeSongText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/['’".,!?/\\:;()\-–—|&+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSignificantTokens(input: string): string[] {
  const norm = normalizeSongText(input);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length > 1 && !NOISE_WORDS.has(t))
    )
  ).sort();
}

export function buildNormalizedSongKey(songTitle: string, artist: string): string {
  const titleTokens = extractSignificantTokens(songTitle);
  const artistTokens = extractSignificantTokens(artist);
  const combined = Array.from(new Set([...titleTokens, ...artistTokens])).sort();
  if (combined.length === 0) {
    return normalizeSongText(`${songTitle} ${artist}`);
  }
  return combined.join(' ');
}

export function areSongsSame(
  a: { videoId: string; songTitle: string; artist: string; youtubeTitle?: string },
  b: { videoId: string; songTitle: string; artist: string; youtubeTitle?: string }
): 'same_video' | 'same_song' | null {
  if (a.videoId && b.videoId && a.videoId === b.videoId) {
    return 'same_video';
  }

  const keyA = buildNormalizedSongKey(a.songTitle, a.artist);
  const keyB = buildNormalizedSongKey(b.songTitle, b.artist);
  if (keyA && keyB && keyA === keyB) {
    return 'same_song';
  }

  // Compare title-only if both have strong title matches and compatible artists
  const titleTokensA = extractSignificantTokens(a.songTitle);
  const titleTokensB = extractSignificantTokens(b.songTitle);
  const artistTokensA = extractSignificantTokens(a.artist);
  const artistTokensB = extractSignificantTokens(b.artist);

  if (titleTokensA.length >= 2 && titleTokensB.length >= 2) {
    const titleA = titleTokensA.join(' ');
    const titleB = titleTokensB.join(' ');
    if (titleA === titleB) {
      if (artistTokensA.length === 0 || artistTokensB.length === 0) {
        return 'same_song';
      }
      const artistOverlap = artistTokensA.filter((t) => artistTokensB.includes(t)).length;
      if (artistOverlap >= 1) {
        return 'same_song';
      }
    }
  }

  // Token Jaccard similarity on combined song + artist tokens
  const setA = new Set(extractSignificantTokens(`${a.songTitle} ${a.artist}`));
  const setB = new Set(extractSignificantTokens(`${b.songTitle} ${b.artist}`));
  if (setA.size >= 2 && setB.size >= 2) {
    let intersection = 0;
    for (const token of setA) {
      if (setB.has(token)) intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    const minSize = Math.min(setA.size, setB.size);
    if (intersection >= 2 && (intersection / union >= 0.72 || intersection / minSize >= 0.85)) {
      return 'same_song';
    }
  }

  return null;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatMinutesLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const totalMins = safe / 60;
  if (totalMins < 1 && safe > 0) {
    return `${safe} sec`;
  }
  const rounded = Math.round(totalMins * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} min`;
}

export function clampPartySize(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.max(1, Math.min(20, Math.round(num)));
}

export function getTotalPeople(singers: Singer[]): number {
  if (singers.length === 0) return 1;
  return singers.reduce((sum, s) => sum + clampPartySize(s.partySize ?? 1), 0);
}

export function getGroupLabel(count: number): string {
  const safe = clampPartySize(count);
  if (safe === 1) return 'Solo';
  if (safe === 2) return 'Duo';
  if (safe === 3) return 'Trio';
  if (safe === 4) return 'Quartet';
  if (safe === 5) return 'Quintet';
  return 'Boy Band';
}

export function getGroupBadgeText(count: number): string {
  const safe = clampPartySize(count);
  if (safe <= 1) return 'Solo';
  return `${getGroupLabel(safe)} (${safe})`;
}

export function formatSingleSinger(singer: Singer): string {
  const size = clampPartySize(singer.partySize ?? 1);
  const extras = (singer.extraNames || '').trim();
  if (size <= 1) return singer.name;
  if (extras) {
    return `${singer.name} & ${extras}`;
  }
  return `${singer.name} (${getGroupLabel(size)})`;
}

export function formatSingers(singers: Singer[]): string {
  if (singers.length === 0) return 'Guest';
  const labels = singers.map(formatSingleSinger);
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} & ${labels[labels.length - 1]}`;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return YOUTUBE_ID_REGEX.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && YOUTUBE_ID_REGEX.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (embedIdx >= 0 && parts[embedIdx + 1] && YOUTUBE_ID_REGEX.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}
