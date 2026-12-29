import type {
  DuplicateMatchInfo,
  GuestPresence,
  PartyTheme,
  QueueEntry,
  RoomMetrics,
  RoomSettings,
  RoomState,
  YouTubeSearchResult,
} from '../types/karaoke.ts';

function authHeaders(hostToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (hostToken) {
    headers.Authorization = `Bearer ${hostToken}`;
  }
  return headers;
}

export async function searchYouTubeKaraoke(
  query: string,
  includeAll = false
): Promise<YouTubeSearchResult[]> {
  const params = new URLSearchParams({ q: query });
  if (includeAll) params.set('all', '1');
  const res = await fetch(`/api/youtube/search?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Search failed.');
  }
  return Array.isArray(data.results) ? data.results : [];
}

export async function createRoomApi(payload: {
  title: string;
  partyLimitMinutes: number;
  hostName: string;
  partyTheme?: PartyTheme;
  customFrameUrl?: string;
  duoMode?: 'instant' | 'approval';
  capMode?: 'active_queue' | 'total_session';
}): Promise<{ room: RoomState; hostToken: string; hostGuestId: string }> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not create room.');
  }
  return data;
}

export async function joinRoomApi(
  code: string,
  name: string,
  partySize = 1,
  extraNames = '',
  existingGuestId?: string
): Promise<{ room: RoomState; guest: GuestPresence }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, partySize, extraNames, guestId: existingGuestId }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not join room.');
  }
  return data;
}

export async function updateGuestProfileApi(
  code: string,
  payload: { guestId: string; name?: string; partySize?: number; extraNames?: string }
): Promise<{ room: RoomState; guest: GuestPresence }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/guest/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not update singer details.');
  }
  return data;
}

export async function fetchRoomApi(
  code: string,
  hostToken?: string | null
): Promise<{ room: RoomState; isHost: boolean }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}`, {
    headers: authHeaders(hostToken),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Room not found.');
  }
  return data;
}

export type SubmitSongResponse =
  | { status: 'added'; room: RoomState; entry: QueueEntry }
  | { status: 'duplicate'; duplicate: DuplicateMatchInfo; room: RoomState }
  | { status: 'full'; message: string; metrics: RoomMetrics }
  | { status: 'already_in_queue'; message: string };

export async function submitSongRequestApi(
  code: string,
  payload: {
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
): Promise<SubmitSongResponse> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (res.status === 409) {
    if (data.code === 'ALREADY_IN_QUEUE') {
      return { status: 'already_in_queue', message: data.message };
    }
    if (data.code === 'DUPLICATE_FOUND') {
      return { status: 'duplicate', duplicate: data.duplicate, room: data.room };
    }
    if (data.code === 'QUEUE_FULL') {
      return { status: 'full', message: data.message, metrics: data.metrics };
    }
  }
  if (!res.ok) {
    throw new Error(data.error || 'Could not add song request.');
  }
  return { status: 'added', room: data.room, entry: data.entry };
}

export async function mergeDuoApi(
  code: string,
  entryId: string,
  guestId: string,
  guestName: string,
  hostToken?: string | null,
  partySize = 1,
  extraNames = ''
): Promise<{ mode: 'merged' | 'invited'; room: RoomState; alreadyIn?: boolean }> {
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(code)}/requests/${encodeURIComponent(entryId)}/merge-duo`,
    {
      method: 'POST',
      headers: authHeaders(hostToken),
      body: JSON.stringify({ guestId, guestName, partySize, extraNames }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not merge duo.');
  }
  return data;
}

export async function respondDuoInviteApi(
  code: string,
  inviteId: string,
  guestId: string,
  accept: boolean,
  hostToken?: string | null
): Promise<{ room: RoomState }> {
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(code)}/duo-invites/${encodeURIComponent(inviteId)}/respond`,
    {
      method: 'POST',
      headers: authHeaders(hostToken),
      body: JSON.stringify({ guestId, accept }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not respond to duo invite.');
  }
  return data;
}

export async function removeEntryApi(
  code: string,
  entryId: string,
  guestId: string,
  hostToken?: string | null
): Promise<{ room: RoomState }> {
  const params = new URLSearchParams({ guestId });
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(code)}/requests/${encodeURIComponent(entryId)}?${params.toString()}`,
    {
      method: 'DELETE',
      headers: authHeaders(hostToken),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not update song.');
  }
  return data;
}

export async function hostNextApi(code: string, hostToken: string): Promise<{ room: RoomState }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/host/next`, {
    method: 'POST',
    headers: authHeaders(hostToken),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not advance stage.');
  return data;
}

export async function hostPlayEntryApi(
  code: string,
  entryId: string,
  hostToken: string
): Promise<{ room: RoomState }> {
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(code)}/host/play/${encodeURIComponent(entryId)}`,
    {
      method: 'POST',
      headers: authHeaders(hostToken),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not start song.');
  return data;
}

export async function hostMoveEntryApi(
  code: string,
  entryId: string,
  direction: 'up' | 'down',
  hostToken: string
): Promise<{ room: RoomState }> {
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(code)}/host/move/${encodeURIComponent(entryId)}`,
    {
      method: 'POST',
      headers: authHeaders(hostToken),
      body: JSON.stringify({ direction }),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not reorder queue.');
  return data;
}

export async function hostSwapVideoApi(
  code: string,
  entryId: string,
  video: { videoId: string; title: string; channel: string; durationSeconds: number },
  hostToken: string
): Promise<{ room: RoomState }> {
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(code)}/host/swap-video/${encodeURIComponent(entryId)}`,
    {
      method: 'POST',
      headers: authHeaders(hostToken),
      body: JSON.stringify(video),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not swap video.');
  return data;
}

export async function hostUpdateSettingsApi(
  code: string,
  patch: Partial<RoomSettings>,
  hostToken: string
): Promise<{ room: RoomState }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/host/settings`, {
    method: 'PATCH',
    headers: authHeaders(hostToken),
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not save settings.');
  return data;
}

export async function hostClearQueueApi(
  code: string,
  scope: 'queued' | 'completed' | 'all',
  hostToken: string
): Promise<{ room: RoomState }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/host/clear`, {
    method: 'POST',
    headers: authHeaders(hostToken),
    body: JSON.stringify({ scope }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not clear queue.');
  return data;
}
