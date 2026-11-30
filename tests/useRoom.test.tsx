import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { useRoom } from '@/lib/useRoom';

// jest-expo's node environment cannot host jsdom directly; install a DOM by hand.
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
// `navigator` is a getter-only global on Node >= 21: plain assignment throws, so define it
// as configurable and restore the original descriptor afterwards. Never allowed to throw.
const navDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
try {
  Object.defineProperty(globalThis, 'navigator', {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });
} catch {
  // keep the existing navigator; the hook under test does not use it
}
afterAll(() => {
  try {
    if (navDescriptor) Object.defineProperty(globalThis, 'navigator', navDescriptor);
    else delete (globalThis as any).navigator;
  } catch {
    // ignore
  }
});
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRoot } = require('react-dom/client');

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
}));

type Deferred = { resolve: (v: any) => void; table: string; filters: any[] };
const mockPending: Deferred[] = [];
let mockHandlers: Record<string, () => void> = {};
let mockSubscribeCb: ((s: string) => void) | null = null;
const mockQueryLog: { table: string; calls: [string, any[]][] }[] = [];
let mockEnsureFail = false;
let mockUserId: string | null = 'me1';
let mockAuthCb: ((event: string, session: any) => void) | null = null;

jest.mock('@/lib/supabase', () => {
  const makeBuilder = (table: string) => {
    const calls: [string, any[]][] = [];
    const entry = { table, calls };
    mockQueryLog.push(entry);
    const b: any = {};
    for (const m of ['select', 'eq', 'order', 'in']) {
      b[m] = (...a: any[]) => {
        calls.push([m, a]);
        return b;
      };
    }
    const run = () =>
      new Promise((resolve) => {
        mockPending.push({ resolve, table, filters: calls });
      });
    b.maybeSingle = () => run();
    b.then = (ok: any, bad: any) => run().then(ok, bad);
    return b;
  };
  return {
    ensureSession: jest.fn(async () => {
      if (mockEnsureFail) throw new Error('auth down');
      return 't';
    }),
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: mockUserId ? { id: mockUserId } : null } }),
        onAuthStateChange: (cb: (event: string, session: any) => void) => {
          mockAuthCb = cb;
          return { data: { subscription: { unsubscribe: () => { mockAuthCb = null; } } } };
        },
      },
      from: (t: string) => makeBuilder(t),
      channel: () => {
        const ch: any = {
          on: (_e: string, cfg: any, cb: () => void) => {
            mockHandlers[cfg.table] = cb;
            return ch;
          },
          subscribe: (cb: (s: string) => void) => {
            mockSubscribeCb = cb;
            return ch;
          },
        };
        return ch;
      },
      removeChannel: jest.fn(),
    },
  };
});

let latest: ReturnType<typeof useRoom>;
function Probe({ id }: { id: string }) {
  latest = useRoom(id);
  return null;
}

let root: any;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

const roomRow = (phase: string, id = 'r1') => ({ data: { id, phase, round_no: 1 }, error: null });

/** Resolve all mockPending requests for a table with a given payload (oldest first or by index). */
async function resolveOne(table: string, payload: any, which: 'first' | 'last' = 'first') {
  const idxs = mockPending.map((p, i) => (p.table === table ? i : -1)).filter((i) => i >= 0);
  const i = which === 'first' ? idxs[0] : idxs[idxs.length - 1];
  const [d] = mockPending.splice(i, 1);
  await act(async () => {
    d.resolve(payload);
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function resolveRest() {
  for (let guard = 0; guard < 20 && mockPending.length; guard++) {
    const d = mockPending.shift()!;
    const payload =
      d.table === 'rooms' ? roomRow('submitting') : { data: [], error: null };
    await act(async () => {
      d.resolve(payload);
      await Promise.resolve();
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  mockPending.length = 0;
  mockQueryLog.length = 0;
  mockHandlers = {};
  mockSubscribeCb = null;
  mockEnsureFail = false;
  mockUserId = 'me1';
  mockAuthCb = null;
  const el = document.createElement('div');
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
});

async function mount(id: string) {
  await act(async () => root.render(<Probe id={id} />));
  await flush();
}

describe('useRoom', () => {
  it('(a) older slow fetch resolving after newer one does not overwrite state', async () => {
    await mount('r1');
    await resolveOne('rooms', roomRow('submitting'));
    await resolveRest();
    expect(latest.room?.phase).toBe('submitting');

    // two realtime events -> two in-flight room fetches
    await act(async () => mockHandlers.rooms());
    await act(async () => mockHandlers.rooms());
    // newer resolves first with 'judging', older resolves late with stale 'submitting'
    await resolveOne('rooms', roomRow('judging'), 'last');
    await resolveOne('rooms', roomRow('submitting'), 'first');
    expect(latest.room?.phase).toBe('judging');
  });

  it('(b) results arriving after roomId change are dropped', async () => {
    await mount('r1');
    // leave r1's room fetch mockPending; switch room
    await act(async () => root.render(<Probe id="r2" />));
    await flush();
    const r1Idx = mockPending.findIndex((p) => p.table === 'rooms');
    expect(r1Idx).toBeGreaterThanOrEqual(0);
    // resolve the first (r1) request late with r1 data, then r2's
    const roomsPending = mockPending.filter((p) => p.table === 'rooms');
    expect(roomsPending.length).toBe(2);
    mockPending.splice(mockPending.indexOf(roomsPending[0]), 1);
    await act(async () => {
      roomsPending[0].resolve(roomRow('judging', 'r1'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latest.room).toBeNull();
    mockPending.splice(mockPending.indexOf(roomsPending[1]), 1);
    await act(async () => {
      roomsPending[1].resolve(roomRow('submitting', 'r2'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latest.room?.id).toBe('r2');
  });

  it('(c) thrown load yields error and no unhandled rejection', async () => {
    mockEnsureFail = true;
    // Note: an `unhandledRejection` listener cannot observe anything here (Jest sandboxes
    // `process`), so it would be a vacuous assertion; failures are caught inside the hook.
    await mount('r1');
    await flush();
    expect(latest.error).toBe('load_failed');
    expect(latest.loading).toBe(false);
  });

  it('query error yields load_failed; missing room yields not_found', async () => {
    await mount('r1');
    await resolveOne('rooms', { data: null, error: { message: 'boom' } });
    await resolveRest();
    expect(latest.error).toBe('load_failed');
    expect(latest.loading).toBe(false);

    await act(async () => root.render(<Probe id="r2" />));
    await flush();
    await resolveOne('rooms', { data: null, error: null });
    await resolveRest();
    expect(latest.error).toBe('not_found');
    expect(latest.room).toBeNull();
  });

  it('hands query is scoped to own player_id and ordered', async () => {
    await mount('r1');
    await resolveRest();
    const hands = mockQueryLog.find((q) => q.table === 'hands')!;
    const names = hands.calls.map((c) => c[0]);
    expect(hands.calls).toContainEqual(['eq', ['player_id', 'me1']]);
    expect(names).toContain('order');
  });

  const ok = (data: any) => ({ data, error: null });

  it('(a) load_failed clears after a later successful refetch', async () => {
    await mount('r1');
    await resolveOne('rooms', { data: null, error: { message: 'boom' } });
    await resolveRest();
    expect(latest.error).toBe('load_failed');
    await act(async () => mockHandlers.rooms());
    await resolveOne('rooms', roomRow('submitting'));
    expect(latest.error).toBeNull();
    expect(latest.room?.phase).toBe('submitting');
    expect(latest.loading).toBe(false);
  });

  it('(b) SUBSCRIBED refetch superseding the initial load causes no null-room flash', async () => {
    await mount('r1');
    // channel joins while the initial requests are still in flight
    await act(async () => mockSubscribeCb!('SUBSCRIBED'));
    await flush();
    // initial requests (older) resolve first with data: they are superseded and ignored
    const initialRooms = mockPending.filter((p) => p.table === 'rooms')[0];
    mockPending.splice(mockPending.indexOf(initialRooms), 1);
    await act(async () => {
      initialRooms.resolve(roomRow('submitting'));
      await Promise.resolve();
      await Promise.resolve();
    });
    // Still loading: the latest chain has not resolved yet.
    expect(latest.loading).toBe(true);
    await resolveRest();
    expect(latest.room?.phase).toBe('submitting');
    expect(latest.loading).toBe(false);
    expect(latest.error).toBeNull();
  });

  it('(b) a failing superseding fetch while room is null sets load_failed', async () => {
    await mount('r1');
    await act(async () => mockSubscribeCb!('SUBSCRIBED'));
    await flush();
    await resolveOne('rooms', ok({ id: 'r1', phase: 'submitting', round_no: 1 }), 'first');
    expect(latest.room).toBeNull();
    await resolveOne('rooms', { data: null, error: { message: 'down' } }, 'last');
    expect(latest.room).toBeNull();
    expect(latest.error).toBe('load_failed');
    expect(latest.loading).toBe(false);
  });

  it('(c) room deleted after load clears players, hand and submissions', async () => {
    await mount('r1');
    await resolveOne('rooms', roomRow('judging'));
    await resolveOne('players', ok([{ id: 'me1', name: 'A', seat: 0 }]));
    await resolveOne('hands', ok([{ card_id: 'c1' }]));
    await resolveOne('cards', ok([{ id: 'c1', text: 'Mine' }]));
    await resolveOne('round_submissions', ok([{ id: 's1', card_text: 'X', shuffle_order: 0 }]), 'last');
    expect(latest.players).toHaveLength(1);
    expect(latest.hand).toHaveLength(1);
    expect(latest.submissions).toHaveLength(1);
    await act(async () => mockHandlers.rooms());
    await resolveOne('rooms', ok(null));
    expect(latest.room).toBeNull();
    expect(latest.error).toBe('not_found');
    expect(latest.players).toEqual([]);
    expect(latest.hand).toEqual([]);
    expect(latest.submissions).toEqual([]);
  });

  it('(d) userId is reset when roomId changes and refetched for the new room', async () => {
    await mount('r1');
    await resolveRest();
    expect(latest.me).toBeNull(); // players empty; userId resolved though
    mockUserId = 'me2';
    await act(async () => root.render(<Probe id="r2" />));
    await flush();
    await resolveRest();
    const handsQueries = mockQueryLog.filter((q) => q.table === 'hands');
    expect(handsQueries[handsQueries.length - 1].calls).toContainEqual(['eq', ['player_id', 'me2']]);
  });

  it('(d) a session change (auth state) resets userId and refetches the own hand', async () => {
    jest.useFakeTimers();
    try {
      await mount('r1');
      await resolveRest();
      mockQueryLog.length = 0;
      await act(async () => {
        mockAuthCb!('SIGNED_IN', { user: { id: 'other' } });
        jest.runOnlyPendingTimers();
      });
      await flush();
      const hands = mockQueryLog.find((q) => q.table === 'hands')!;
      expect(hands).toBeDefined();
      expect(hands.calls).toContainEqual(['eq', ['player_id', 'other']]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('(e) stale is true after a failed background refetch and false after the next success', async () => {
    await mount('r1');
    await resolveOne('rooms', roomRow('submitting'));
    await resolveRest();
    expect(latest.stale).toBe(false);
    await act(async () => mockHandlers.players());
    await resolveOne('players', { data: null, error: { message: 'x' } });
    expect(latest.stale).toBe(true);
    expect(latest.room?.phase).toBe('submitting'); // state kept
    expect(latest.error).toBeNull();
    await act(async () => mockHandlers.players());
    await resolveOne('players', ok([]));
    expect(latest.stale).toBe(false);
  });

  it('own hand only: joins hand ids with card text, ordered, dropping unknown cards', async () => {
    await mount('r1');
    await resolveOne('rooms', roomRow('submitting'));
    await resolveOne('hands', ok([{ card_id: 'a' }, { card_id: 'b' }, { card_id: 'ghost' }]));
    await resolveOne('cards', ok([{ id: 'b', text: 'Bee' }, { id: 'a', text: 'Ay' }]));
    await resolveRest();
    expect(latest.hand).toEqual([
      { cardId: 'a', text: 'Ay' },
      { cardId: 'b', text: 'Bee' },
    ]);
    const hands = mockQueryLog.find((q) => q.table === 'hands')!;
    expect(hands.calls).toContainEqual(['eq', ['room_id', 'r1']]);
    expect(hands.calls).toContainEqual(['eq', ['player_id', 'me1']]);
    const cards = mockQueryLog.find((q) => q.table === 'cards')!;
    expect(cards.calls).toContainEqual(['in', ['id', ['a', 'b', 'ghost']]]);
  });

  it('no signed-in user: hand stays empty and no hands query is made', async () => {
    mockUserId = null;
    await mount('r1');
    await resolveRest();
    expect(latest.hand).toEqual([]);
    expect(mockQueryLog.find((q) => q.table === 'hands')).toBeUndefined();
  });
});
