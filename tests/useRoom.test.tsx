import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { useRoom } from '@/lib/useRoom';

// jest-expo's node environment cannot host jsdom directly; install a DOM by hand.
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).navigator = dom.window.navigator;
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
      auth: { getUser: async () => ({ data: { user: { id: 'me1' } } }) },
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
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    await mount('r1');
    await flush();
    expect(latest.error).toBe('load_failed');
    expect(latest.loading).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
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
});
