import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ensureSession, supabase } from '@/lib/supabase';
import type { HandCard, Player, Room, Submission } from '@/lib/types';

export function useRoom(roomId: string | null | undefined) {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [hand, setHand] = useState<HandCard[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const subKey = useRef('');

  const fetchRoom = useCallback(async () => {
    if (!roomId) return null;
    const { data } = await supabase.from('rooms').select('*').eq('id', roomId).maybeSingle();
    if (data) setRoom(data as Room);
    return (data as Room | null) ?? null;
  }, [roomId]);

  const fetchPlayers = useCallback(async () => {
    if (!roomId) return;
    const { data } = await supabase
      .from('players')
      .select('*')
      .eq('room_id', roomId)
      .order('seat', { ascending: true });
    if (data) setPlayers(data as Player[]);
  }, [roomId]);

  const fetchHand = useCallback(async () => {
    if (!roomId) return;
    const { data: rows } = await supabase.from('hands').select('card_id').eq('room_id', roomId);
    const ids = (rows ?? []).map((r: { card_id: string }) => r.card_id);
    if (ids.length === 0) {
      setHand([]);
      return;
    }
    const { data: cards } = await supabase.from('cards').select('id, text').in('id', ids);
    const byId = new Map((cards ?? []).map((c: { id: string; text: string }) => [c.id, c.text]));
    setHand(ids.filter((id) => byId.has(id)).map((id) => ({ cardId: id, text: byId.get(id)! })));
  }, [roomId]);

  const fetchSubmissions = useCallback(async () => {
    if (!roomId) return;
    const { data } = await supabase
      .from('round_submissions')
      .select('*')
      .eq('room_id', roomId)
      .order('shuffle_order', { ascending: true });
    if (data) setSubmissions(data as Submission[]);
  }, [roomId]);

  const refetchAll = useCallback(async () => {
    await Promise.all([fetchRoom(), fetchPlayers(), fetchHand(), fetchSubmissions()]);
  }, [fetchRoom, fetchPlayers, fetchHand, fetchSubmissions]);

  // Initial load + user id.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setRoom(null);
    setPlayers([]);
    setHand([]);
    setSubmissions([]);
    (async () => {
      try {
        await ensureSession();
        const { data } = await supabase.auth.getUser();
        if (!cancelled) setUserId(data.user?.id ?? null);
        await refetchAll();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId, refetchAll]);

  // Realtime subscriptions; refetch whenever the channel (re)joins.
  useEffect(() => {
    if (!roomId) return;
    const channel = supabase
      .channel(`room:${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, () => {
        fetchRoom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` }, () => {
        fetchPlayers();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hands', filter: `room_id=eq.${roomId}` }, () => {
        fetchHand();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') refetchAll();
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId, fetchRoom, fetchPlayers, fetchHand, refetchAll]);

  // Refetch on app foreground.
  useEffect(() => {
    if (!roomId) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refetchAll();
    });
    return () => sub.remove();
  }, [roomId, refetchAll]);

  // Submissions are not published: refetch when phase / round changes.
  const phase = room?.phase ?? null;
  const roundNo = room?.round_no ?? 0;
  useEffect(() => {
    const key = `${roundNo}:${phase}`;
    if (subKey.current === key) return;
    subKey.current = key;
    if (roomId) fetchSubmissions();
  }, [roomId, phase, roundNo, fetchSubmissions]);

  const me = players.find((p) => p.id === userId) ?? null;

  return { room, players, hand, submissions, me, loading };
}
