import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import type { Room } from '@/lib/types';
import { api } from '@/lib/api';

type Screen = 'lobby' | 'round' | 'results';

const screenFor = (status: Room['status']): Screen =>
  status === 'lobby' ? 'lobby' : status === 'playing' ? 'round' : 'results';

/** Redirects to the screen matching room.status (lobby -> round -> results). */
export function useRoomNav(roomId: string, room: Room | null, current: Screen) {
  const router = useRouter();
  const target = room ? screenFor(room.status) : null;
  useEffect(() => {
    if (target && target !== current) router.replace(`/room/${roomId}/${target}`);
  }, [target, current, roomId, router]);
}

/** Leaves the room (best effort) and returns Home. */
export function useLeave(roomId: string) {
  const router = useRouter();
  return async () => {
    try {
      await api.leaveRoom(roomId);
    } catch {
      // leaving locally still makes sense if the call failed
    }
    router.replace('/');
  };
}
