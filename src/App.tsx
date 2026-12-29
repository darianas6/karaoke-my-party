import { useCallback, useEffect, useState } from 'react';
import type { PartyTheme, RoomNotice, RoomState } from './types/karaoke.ts';
import { createRoomApi, joinRoomApi } from './lib/api.ts';
import { useRoomSocket } from './hooks/useRoomSocket.ts';
import { LandingView } from './components/LandingView.tsx';
import { HostView } from './components/HostView.tsx';
import { GuestView } from './components/GuestView.tsx';

interface ActiveSession {
  role: 'host' | 'guest';
  roomCode: string;
  guestId: string;
  guestName: string;
  partySize: number;
  extraNames: string;
  hostToken?: string;
}

export default function App() {
  const [initialRoomCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  });

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [landingError, setLandingError] = useState<string | null>(null);
  const [notice, setNotice] = useState<RoomNotice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const handleState = useCallback((nextState: RoomState) => {
    setRoom(nextState);
  }, []);

  const handleGuests = useCallback((guests: RoomState['guests']) => {
    setRoom((prev) => (prev ? { ...prev, guests } : prev));
  }, []);

  const handleNotice = useCallback((incoming: RoomNotice) => {
    setNotice(incoming);
  }, []);

  const handleSocketError = useCallback((message: string) => {
    setLandingError(message);
  }, []);

  const connectionStatus = useRoomSocket({
    roomCode: session?.roomCode ?? null,
    guestId: session?.guestId ?? null,
    guestName: session?.guestName ?? 'Guest',
    hostToken: session?.hostToken,
    onState: handleState,
    onGuests: handleGuests,
    onNotice: handleNotice,
    onError: handleSocketError,
  });

  const handleHostRoom = async (input: {
    title: string;
    hostName: string;
    partyLimitMinutes: number;
    partyTheme: PartyTheme;
  }) => {
    try {
      const created = await createRoomApi(input);
      setRoom(created.room);
      setSession({
        role: 'host',
        roomCode: created.room.code,
        guestId: created.hostGuestId,
        guestName: input.hostName,
        partySize: 1,
        extraNames: '',
        hostToken: created.hostToken,
      });
      const url = new URL(window.location.href);
      url.searchParams.set('room', created.room.code);
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      setLandingError(err instanceof Error ? err.message : 'Could not create room.');
    }
  };

  const handleJoinRoom = async (input: {
    code: string;
    name: string;
    partySize: number;
    extraNames: string;
  }) => {
    try {
      const joined = await joinRoomApi(input.code, input.name, input.partySize, input.extraNames);
      setRoom(joined.room);
      setSession({
        role: 'guest',
        roomCode: joined.room.code,
        guestId: joined.guest.guestId,
        guestName: joined.guest.name,
        partySize: joined.guest.partySize ?? input.partySize,
        extraNames: joined.guest.extraNames ?? input.extraNames,
      });
      const url = new URL(window.location.href);
      url.searchParams.set('room', joined.room.code);
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      setLandingError(err instanceof Error ? err.message : 'Could not join room.');
    }
  };

  const handleLeave = () => {
    setSession(null);
    setRoom(null);
    setNotice(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  if (!session || !room) {
    return (
      <LandingView
        initialRoomCode={initialRoomCode}
        onHostRoom={handleHostRoom}
        onJoinRoom={handleJoinRoom}
        error={landingError}
        clearError={() => setLandingError(null)}
      />
    );
  }

  if (session.role === 'host' && session.hostToken) {
    return (
      <HostView
        room={room}
        hostToken={session.hostToken}
        hostGuestId={session.guestId}
        hostName={session.guestName}
        connectionStatus={connectionStatus}
        notice={notice}
        onDismissNotice={() => setNotice(null)}
        onRoomUpdate={setRoom}
        onLeave={handleLeave}
      />
    );
  }

  return (
    <GuestView
      room={room}
      guestId={session.guestId}
      guestName={session.guestName}
      defaultPartySize={session.partySize}
      defaultExtraNames={session.extraNames}
      connectionStatus={connectionStatus}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      onRoomUpdate={setRoom}
      onLeave={handleLeave}
    />
  );
}
