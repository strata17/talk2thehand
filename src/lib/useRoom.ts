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
  // True after a background refetch failed; false again once every failed resource refetched OK.
  const [stale, setStale] = useState(false);

  const subKey = useRef('');
  const userIdRef = useRef<string | null>(null);
  // Bumped whenever roomId changes: results from an older generation are dropped.
  const gen = useRef(0);
  // Per-resource request counters: only the latest issued request may write.
  const seq = useRef<Record<Resource, number>>({ room: 0, players: 0, hand: 0, submissions: 0 });
  // Resources whose latest request failed / that have been applied at least once since (re)mount.
  const failed = useRef(new Set<Resource>());
  const loaded = useRef(new Set<Resource>());
  const loadingRef = useRef(true);
  const roomRef = useRef<Room | null>(null);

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

  const finishLoading = useCallback(() => {
    loadingRef.current = false;
    setLoading(false);
  }, []);

  const markOk = useCallback(
    (r: Resource) => {
      failed.current.delete(r);
      loaded.current.add(r);
      setStale(failed.current.size > 0);
      if (failed.current.size === 0 && loaded.current.size === 4) {
        finishLoading();
        // Every resource is healthy again: a previous load failure is over.
        setError((e) => (e === 'load_failed' ? null : e));
      }
    },
    [finishLoading],
  );

  const markFail = useCallback(
    (r: Resource) => {
      failed.current.add(r);
      setStale(true);
      // While loading, or when there is no room to show, the failure must be visible.
      if (loadingRef.current || roomRef.current === null) {
        setError((e) => (e === 'not_found' ? e : 'load_failed'));
        finishLoading();
      }
    },
    [finishLoading],
  );

  /**
   * Runs one fetch as the latest request for `r`. Superseded requests are
   * dropped silently; the current one reports success/failure for loading,
   * error and stale bookkeeping. Throws on failure (callers decide to surface).
   */
  const track = useCallback(
    async (r: Resource, work: (current: () => boolean) => Promise<void>) => {
      const current = begin(r);
      try {
        await work(current);
      } catch (e) {
        if (current()) markFail(r);
        throw e;
      }
      if (current()) markOk(r);
    },
    [begin, markOk, markFail],
  );

  const fetchRoom = useCallback(async () => {
    if (!roomId) return;
    await track('room', async (current) => {
      const { data, error: err } = await supabase
        .from('rooms')
        .select('*')
        .eq('id', roomId)
        .maybeSingle();
      if (!current()) return;
      if (err) throw err;
      if (!data) {
        // Room deleted: drop everything derived from it and invalidate in-flight requests.
        roomRef.current = null;
        subKey.current = '';
        seq.current.players++;
        seq.current.hand++;
        seq.current.submissions++;
        setRoom(null);
        setPlayers([]);
        setHand([]);
        setSubmissions([]);
        setError('not_found');
        return;
      }
      roomRef.current = data as Room;
      setRoom(data as Room);
      setError((e) => (e === 'not_found' ? null : e));
    });
  }, [roomId, track]);

  const fetchPlayers = useCallback(async () => {
    if (!roomId) return;
    await track('players', async (current) => {
      const { data, error: err } = await supabase
        .from('players')
        .select('*')
        .eq('room_id', roomId)
        .order('seat', { ascending: true });
      if (!current()) return;
      if (err) throw err;
      setPlayers((data ?? []) as Player[]);
    });
  }, [roomId, track]);

  const fetchHand = useCallback(async () => {
    if (!roomId) return;
    await track('hand', async (current) => {
      const uid = await getUid();
      if (!current()) return;
      if (!uid) {
        setHand([]);
        return;
      }
      // Own hand only: scoped by player_id (RLS enforces the same server-side).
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
    });
  }, [roomId, track, getUid]);

  const fetchSubmissions = useCallback(async () => {
    if (!roomId) return;
    await track('submissions', async (current) => {
      const { data, error: err } = await supabase
        .from('round_submissions')
        .select('*')
        .eq('room_id', roomId)
        .order('shuffle_order', { ascending: true });
      if (!current()) return;
      if (err) throw err;
      setSubmissions((data ?? []) as Submission[]);
    });
  }, [roomId, track]);

  /** Background refetch (realtime / foreground): failures keep existing state. */
  const quiet = useCallback((p: Promise<unknown>) => {
    p.catch(() => {});
  }, []);

  const refetchAll = useCallback(
    () => Promise.all([fetchRoom(), fetchPlayers(), fetchHand(), fetchSubmissions()]),
    [fetchRoom, fetchPlayers, fetchHand, fetchSubmissions],
  );

  // Initial load. `loading` ends only when all four resources were applied (by this
  // request chain or a newer one, e.g. the SUBSCRIBED refetch) or a latest request failed.
  useEffect(() => {
    gen.current++;
    subKey.current = '';
    userIdRef.current = null;
    roomRef.current = null;
    failed.current.clear();
    loaded.current.clear();
    loadingRef.current = true;
    let cancelled = false;
    setUserId(null);
    setLoading(true);
    setError(null);
    setStale(false);
    setRoom(null);
    setPlayers([]);
    setHand([]);
    setSubmissions([]);
    if (!roomId) {
      loadingRef.current = false;
      setLoading(false);
      return;
    }
    (async () => {
      try {
        await getUid();
      } catch {
        if (!cancelled) {
          setError('load_failed');
          finishLoading();
        }
        return;
      }
      // Failures are recorded per resource by `track`; nothing to do here.
      await refetchAll().catch(() => {});
    })();
    return () => {
      cancelled = true;
      gen.current++;
    };
  }, [roomId, refetchAll, getUid, finishLoading]);

  // Session identity changes (sign-out / re-auth as another user): reset and refetch the hand.
  useEffect(() => {
    if (!roomId) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user?.id ?? null;
      if (next === userIdRef.current) return;
      userIdRef.current = next;
      setUserId(next);
      // Deferred: supabase auth calls must not run inside this callback.
      setTimeout(() => quiet(fetchHand()), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [roomId, fetchHand, quiet]);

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

  return { room, players, hand, submissions, me, loading, error, stale };
}
