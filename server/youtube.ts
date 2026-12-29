import yts from 'yt-search';
import {
  YOUTUBE_ID_REGEX,
  buildNormalizedSongKey,
  cleanKaraokeTitle,
  extractYouTubeVideoId,
  formatDuration,
} from '../src/types/karaoke.ts';
import type { YouTubeSearchResult } from '../src/types/karaoke.ts';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const CACHE_TTL_MS = 1000 * 60 * 10; // 10 minutes
const EMBED_CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour
const MAX_CACHE_ITEMS = 250;
const searchCache = new Map<string, CacheEntry<YouTubeSearchResult[]>>();
const lookupCache = new Map<string, CacheEntry<YouTubeSearchResult>>();
const embedCache = new Map<string, CacheEntry<boolean>>();

// Gentle per-IP rate limiting for upstream YouTube queries
const rateWindow = new Map<string, { count: number; resetAt: number }>();

export function checkSearchRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || 'unknown';
  const entry = rateWindow.get(key);
  if (!entry || entry.resetAt <= now) {
    rateWindow.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 40) {
    return false;
  }
  entry.count += 1;
  return true;
}

function setCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttl = CACHE_TTL_MS): void {
  if (map.size >= MAX_CACHE_ITEMS) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  map.set(key, { value, expiresAt: Date.now() + ttl });
}

/**
 * Checks whether YouTube allows embedding a video on third-party sites.
 * YouTube oEmbed returns HTTP 200 for embeddable videos and 401/403 when
 * uploaders (such as Sing King or KaraFun) disable embedding.
 */
export async function checkVideoEmbeddable(videoId: string): Promise<boolean> {
  if (!YOUTUBE_ID_REGEX.test(videoId)) return false;
  const cached = embedCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const oembedUrl = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}`;
    const res = await fetch(oembedUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(3500),
    });
    const ok = res.status === 200;
    setCache(embedCache, videoId, ok, EMBED_CACHE_TTL_MS);
    return ok;
  } catch {
    // On network timeout, don't falsely cache as blocked forever
    return true;
  }
}

function isLikelyKaraoke(title: string, channel: string): boolean {
  const combined = `${title} ${channel}`.toLowerCase();
  return (
    combined.includes('karaoke') ||
    combined.includes('karafun') ||
    combined.includes('sing king') ||
    combined.includes('instrumental') ||
    combined.includes('backing track') ||
    combined.includes('sing along') ||
    combined.includes('sing-along') ||
    combined.includes('with lyrics') ||
    combined.includes('no vocals')
  );
}

export async function searchKaraokeVideos(rawQuery: string, includeAll = false): Promise<YouTubeSearchResult[]> {
  const cleanedQuery = rawQuery.trim().slice(0, 120);
  if (!cleanedQuery) return [];

  // Direct YouTube URL pasted into search box
  const directId = extractYouTubeVideoId(cleanedQuery);
  if (directId) {
    const single = await lookupYouTubeVideo(directId);
    return single ? [single] : [];
  }

  const lower = cleanedQuery.toLowerCase();
  const searchQuery =
    includeAll || lower.includes('karaoke') || lower.includes('instrumental')
      ? cleanedQuery
      : `${cleanedQuery} karaoke`;

  const cacheKey = `${includeAll ? 'all' : 'k'}:${searchQuery.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const result = await yts(searchQuery);
  const videos = Array.isArray(result.videos) ? result.videos : [];

  const mapped: YouTubeSearchResult[] = videos
    .filter((v) => v && YOUTUBE_ID_REGEX.test(v.videoId) && v.seconds > 15 && v.seconds <= 1800)
    .map((v) => {
      const channel = v.author?.name?.trim() || 'YouTube';
      const parsed = cleanKaraokeTitle(v.title || '', channel);
      const durationSeconds = Math.max(1, Math.round(v.seconds));
      const karaokeLikely = isLikelyKaraoke(v.title || '', channel);
      return {
        videoId: v.videoId,
        title: (v.title || 'Untitled Video').trim(),
        channel,
        durationSeconds,
        durationText: v.timestamp || formatDuration(durationSeconds),
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
        views: typeof v.views === 'number' ? v.views : 0,
        parsedSongTitle: parsed.songTitle,
        parsedArtist: parsed.artist,
        normalizedKey: buildNormalizedSongKey(parsed.songTitle, parsed.artist),
        isKaraokeLikely: karaokeLikely,
      };
    });

  // Pre-sort before checking embeddability on the top 16 candidates
  const preRanked = mapped.sort((a, b) => {
    const score = (item: YouTubeSearchResult) => {
      let s = 0;
      if (item.isKaraokeLikely) s += 100;
      if (item.title.toLowerCase().includes('karaoke')) s += 30;
      if (item.views > 50_000) s += 15;
      if (item.views > 500_000) s += 15;
      if (item.durationSeconds >= 90 && item.durationSeconds <= 480) s += 20;
      // Slightly deprioritize channels that frequently block third-party embeds so embeddable versions enter the top 16
      const ch = item.channel.toLowerCase();
      if (ch.includes('starlight') || ch.includes('zoom karaoke') || ch.includes('cckaraoke') || ch.includes('party tyme')) {
        s += 25;
      }
      return s;
    };
    return score(b) - score(a);
  });

  const candidates = preRanked.slice(0, 16);
  const embedChecks = await Promise.all(
    candidates.map(async (item) => {
      const embeddable = await checkVideoEmbeddable(item.videoId);
      return { ...item, embeddable };
    })
  );

  // Filter strictly to embeddable videos first; only fall back to showing blocked ones if zero embeddable results exist
  const embeddableOnly = embedChecks.filter((v) => v.embeddable !== false);
  const finalPool = includeAll
    ? embedChecks.sort((a, b) => Number(Boolean(b.embeddable)) - Number(Boolean(a.embeddable)))
    : embeddableOnly.length > 0
      ? embeddableOnly
      : embedChecks;

  const top = finalPool.slice(0, 10);
  setCache(searchCache, cacheKey, top);
  for (const item of top) {
    setCache(lookupCache, item.videoId, item);
  }
  return top;
}

export async function lookupYouTubeVideo(videoIdOrUrl: string): Promise<YouTubeSearchResult | null> {
  const videoId = extractYouTubeVideoId(videoIdOrUrl);
  if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) return null;

  const cached = lookupCache.get(videoId);
  if (cached && cached.expiresAt > Date.now() && cached.value.embeddable !== undefined) {
    return cached.value;
  }

  const embeddablePromise = checkVideoEmbeddable(videoId);

  try {
    const pageUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const response = await fetch(pageUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(7000),
    });

    if (response.ok) {
      const html = await response.text();
      const lengthMatch = html.match(/"lengthSeconds":"(\d+)"/);
      const titleMatch = html.match(/<meta name="title" content="([^"]+)"/) || html.match(/"title":"((?:\\.|[^"\\])+)"/);
      const authorMatch = html.match(/"author":"((?:\\.|[^"\\])+)"/);

      const durationSeconds = lengthMatch ? Math.max(1, parseInt(lengthMatch[1], 10)) : 0;
      if (durationSeconds > 0 && durationSeconds <= 3600) {
        const decode = (s: string) =>
          s
            .replace(/\\"/g, '"')
            .replace(/\\u0026/g, '&')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");
        const title = titleMatch ? decode(titleMatch[1]) : 'YouTube Video';
        const channel = authorMatch ? decode(authorMatch[1]) : 'YouTube';
        const parsed = cleanKaraokeTitle(title, channel);
        const embeddable = await embeddablePromise;
        const item: YouTubeSearchResult = {
          videoId,
          title,
          channel,
          durationSeconds,
          durationText: formatDuration(durationSeconds),
          thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          views: 0,
          parsedSongTitle: parsed.songTitle,
          parsedArtist: parsed.artist,
          normalizedKey: buildNormalizedSongKey(parsed.songTitle, parsed.artist),
          isKaraokeLikely: isLikelyKaraoke(title, channel),
          embeddable,
        };
        setCache(lookupCache, videoId, item);
        return item;
      }
    }
  } catch {
    // Fallback below to yt-search
  }

  try {
    const res = await yts(videoId);
    const exact = res.videos.find((v) => v.videoId === videoId);
    if (exact && exact.seconds > 0) {
      const channel = exact.author?.name?.trim() || 'YouTube';
      const parsed = cleanKaraokeTitle(exact.title || '', channel);
      const embeddable = await embeddablePromise;
      const item: YouTubeSearchResult = {
        videoId: exact.videoId,
        title: (exact.title || 'YouTube Video').trim(),
        channel,
        durationSeconds: Math.max(1, Math.round(exact.seconds)),
        durationText: exact.timestamp || formatDuration(exact.seconds),
        thumbnail: `https://i.ytimg.com/vi/${exact.videoId}/mqdefault.jpg`,
        views: exact.views || 0,
        parsedSongTitle: parsed.songTitle,
        parsedArtist: parsed.artist,
        normalizedKey: buildNormalizedSongKey(parsed.songTitle, parsed.artist),
        isKaraokeLikely: isLikelyKaraoke(exact.title || '', channel),
        embeddable,
      };
      setCache(lookupCache, videoId, item);
      return item;
    }
  } catch {
    return null;
  }

  return null;
}
