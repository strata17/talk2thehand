import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ensureSession, supabase } from '@/lib/supabase';
import type { HandCard, Player, Room, RoomError, Submission } from '@/lib/types';

type Resource = 'room' | 'players' | 'hand' | 'submissions';

export function useRoom(roomId: string | null | undefined) {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [hand, setHand] = useState<HandCard[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<RoomError>(null);

  const subKey = useRef('');
  const userIdRef = useRef<string | null>(null);
  // Bumped whenever roomId changes: results from an older generation are dropped.
  const gen = useRef(0);
  // Per-resource request counters: only the latest issued request may write.
  const seq = useRef<Record<Resource, number>>({ room: 0, players: 0, hand: 0, submissions: 0 });

  /** Start a request; returns a predicate telling whether it is still the latest. */
  const begin = useCallback((r: Resource) => {
    const g = gen.current;
    const n = ++seq.current[r];
    return () => g === gen.current && n === seq.current[r];
  }, []);

  const getUid = useCallback(async () => {
    if (userIdRef.current) return userIdRef.current;
    await ensureSession();
    const { data } = await supabase.auth.getUser();
    const id = data.user?.id ?? null;
    userIdRef.current = id;
    setUserId(id);
    return id;
  }, []);

  // Fetchers throw on query failure; callers decide how to surface it.
  const fetchRoom = useCallback(async () => {
    if (!roomId) return;
    const current = begin('room');
    const { data, error: err } = await supabase
      .from('rooms')
      .select('*')
      .eq('id', roomId)
      .maybeSingle();
    if (!current()) return;
    if (err) throw err;
    if (!data) {
      setRoom(null);
      setError('not_found');
      return;
    }
    setRoom(data as Room);
    setError((e) => (e === 'not_found' ? null : e));
  }, [roomId, begin]);

  const fetchPlayers = useCallback(async () => {
    if (!roomId) return;
    const current = begin('players');
    const { data, error: err } = await supabase
      .from('players')
      .select('*')
      .eq('room_id', roomId)
      .order('seat', { ascending: true });
    if (!current()) return;
    if (err) throw err;
    setPlayers((data ?? []) as Player[]);
  }, [roomId, begin]);

  const fetchHand = useCallback(async () => {
    if (!roomId) return;
    const current = begin('hand');
    const uid = await getUid();
    if (!current()) return;
    if (!uid) {
      setHand([]);
      return;
    }
    const { data: rows, error: err } = await supabase
      .from('hands')
      .select('card_id')
      .eq('room_id', roomId)
      .eq('player_id', uid)
      .order('card_id', { ascending: true });
    if (!current()) return;
    if (err) throw err;
    const ids = (rows ?? []).map((r: { card_id: string }) => r.card_id);
    if (ids.length === 0) {
      setHand([]);
      return;
    }
    const { data: cards, error: err2 } = await supabase
      .from('cards')
      .select('id, text')
      .in('id', ids);
    if (!current()) return;
    if (err2) throw err2;
    const byId = new Map((cards ?? []).map((c: { id: string; text: string }) => [c.id, c.text]));
    setHand(ids.filter((id) => byId.has(id)).map((id) => ({ cardId: id, text: byId.get(id)! })));
  }, [roomId, begin, getUid]);

  const fetchSubmissions = useCallback(async () => {
    if (!roomId) return;
    const current = begin('submissions');
    const { data, error: err } = await supabase
      .from('round_submissions')
      .select('*')
      .eq('room_id', roomId)
      .order('shuffle_order', { ascending: true });
    if (!current()) return;
    if (err) throw err;
    setSubmissions((data ?? []) as Submission[]);
  }, [roomId, begin]);

  /** Background refetch (realtime / foreground): failures keep existing state. */
  const quiet = useCallback((p: Promise<unknown>) => {
    p.catch(() => {});
  }, []);

  const refetchAll = useCallback(
    () => Promise.all([fetchRoom(), fetchPlayers(), fetchHand(), fetchSubmissions()]),
    [fetchRoom, fetchPlayers, fetchHand, fetchSubmissions],
  );

  // Initial load.
  useEffect(() => {
    gen.current++;
    subKey.current = '';
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRoom(null);
    setPlayers([]);
    setHand([]);
    setSubmissions([]);
    (async () => {
      try {
        await getUid();
        await refetchAll();
      } catch {
        if (!cancelled) setError('load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      gen.current++;
    };
  }, [roomId, refetchAll, getUid]);

  // Realtime subscriptions; refetch whenever the channel (re)joins.
  useEffect(() => {
    if (!roomId) return;
    const channel = supabase
      .channel(`room:${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, () =>
        quiet(fetchRoom()),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` }, () =>
        quiet(fetchPlayers()),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hands', filter: `room_id=eq.${roomId}` }, () =>
        quiet(fetchHand()),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') quiet(refetchAll());
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId, fetchRoom, fetchPlayers, fetchHand, refetchAll, quiet]);

  // Refetch on app foreground.
  useEffect(() => {
    if (!roomId) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') quiet(refetchAll());
    });
    return () => sub.remove();
  }, [roomId, refetchAll, quiet]);

  // Submissions are not published: refetch when phase / round changes.
  const phase = room?.phase ?? null;
  const roundNo = room?.round_no ?? 0;
  const hasRoom = room !== null;
  useEffect(() => {
    if (!roomId || !hasRoom) return;
    const key = `${roundNo}:${phase}`;
    if (subKey.current === key) return;
    subKey.current = key;
    quiet(fetchSubmissions());
  }, [roomId, hasRoom, phase, roundNo, fetchSubmissions, quiet]);

  const me = players.find((p) => p.id === userId) ?? null;

  return { room, players, hand, submissions, me, loading, error };
}
