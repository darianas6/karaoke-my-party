import { useEffect, useRef, useState } from 'react';
import type { GuestPresence, RoomNotice, RoomState } from '../types/karaoke.ts';

interface UseRoomSocketOptions {
  roomCode: string | null;
  guestId: string | null;
  guestName: string;
  hostToken?: string | null;
  onState: (state: RoomState) => void;
  onGuests?: (guests: GuestPresence[]) => void;
  onNotice?: (notice: RoomNotice) => void;
  onError?: (message: string) => void;
}

export function useRoomSocket({
  roomCode,
  guestId,
  guestName,
  hostToken,
  onState,
  onGuests,
  onNotice,
  onError,
}: UseRoomSocketOptions): 'connecting' | 'live' | 'reconnecting' | 'idle' {
  const [status, setStatus] = useState<'connecting' | 'live' | 'reconnecting' | 'idle'>('idle');
  const callbacksRef = useRef({ onState, onGuests, onNotice, onError });
  callbacksRef.current = { onState, onGuests, onNotice, onError };

  useEffect(() => {
    if (!roomCode || !guestId) {
      setStatus('idle');
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socketUrl = `${protocol}//${window.location.host}/ws`;
      ws = new WebSocket(socketUrl);

      ws.onopen = () => {
        if (cancelled || !ws) return;
        attempt = 0;
        setStatus('live');
        ws.send(
          JSON.stringify({
            type: 'room:subscribe',
            code: roomCode,
            guestId,
            name: guestName,
            hostToken: hostToken || undefined,
          })
        );
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'room:state' && msg.state) {
            callbacksRef.current.onState(msg.state);
          } else if (msg.type === 'presence:update' && Array.isArray(msg.guests)) {
            callbacksRef.current.onGuests?.(msg.guests);
          } else if (msg.type === 'room:notice' && msg.notice) {
            callbacksRef.current.onNotice?.(msg.notice);
          } else if (msg.type === 'error' && msg.message) {
            callbacksRef.current.onError?.(msg.message);
          }
        } catch {
          // Ignore malformed server message
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setStatus('reconnecting');
        const delay = Math.min(8000, 1000 * Math.pow(1.5, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [roomCode, guestId, guestName, hostToken]);

  return status;
}
