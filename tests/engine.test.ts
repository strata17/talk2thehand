import {
  normalizeCode,
  isValidCode,
  makeRoomCode,
  uniqueName,
  shuffle,
  dealHands,
  refillHand,
  nextBoss,
  canPlay,
  winners,
} from '../supabase/functions/_shared/engine';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const deck = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`);

describe('room codes', () => {
  test('normalizeCode', () => {
    expect(normalizeCode(' ab cd ')).toBe('ABCD');
  });
  test('isValidCode', () => {
    expect(isValidCode('AB1D')).toBe(false);
    expect(isValidCode('ABCD')).toBe(true);
    expect(isValidCode('ABC')).toBe(false);
    expect(isValidCode('ABCDE')).toBe(false);
    expect(isValidCode('abcd')).toBe(false);
  });
  test('makeRoomCode avoids taken and is valid', () => {
    const rng = seeded(7);
    const taken = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const c = makeRoomCode(rng, taken);
      expect(isValidCode(c)).toBe(true);
      expect(taken.has(c)).toBe(false);
      taken.add(c);
    }
  });
  test('makeRoomCode skips a taken code', () => {
    const first = makeRoomCode(() => 0, new Set());
    const second = makeRoomCode(() => 0, new Set([first]));
    expect(second).not.toBe(first);
    expect(isValidCode(second)).toBe(true);
  });
  test('makeRoomCode works past 500 taken codes drawn from the same rng', () => {
    const replay = seeded(11);
    const taken = new Set<string>();
    for (let i = 0; i < 500; i++) {
      let c = '';
      for (let k = 0; k < 4; k++) c += String.fromCharCode(65 + Math.floor(replay() * 26));
      taken.add(c);
    }
    const c = makeRoomCode(seeded(11), taken);
    expect(isValidCode(c)).toBe(true);
    expect(taken.has(c)).toBe(false);
  });
  test('makeRoomCode with constant rng never loops forever and throws when full', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 300; i++) taken.add(makeRoomCode(() => 0, taken));
    expect(taken.size).toBe(300);
    // (handled in the stress test below)
    const all = new Set<string>();
    const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const a of L) for (const b of L) for (const c of L) for (const d of L) all.add(a + b + c + d);
    expect(() => makeRoomCode(() => 0, all)).toThrow('no_codes_left');
  });
});

describe('makeRoomCode retry stress', () => {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const allCodes = (): string[] => {
    const out: string[] = [];
    for (const a of L) for (const b of L) for (const c of L) for (const d of L) out.push(a + b + c + d);
    return out;
  };

  test('constant rng: 2000 consecutive calls each return a new valid code', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const c = makeRoomCode(() => 0, taken);
      expect(isValidCode(c)).toBe(true);
      expect(taken.has(c)).toBe(false);
      taken.add(c);
    }
    expect(taken.size).toBe(2000);
  });

  test('nearly full space: finds one of the few free codes quickly', () => {
    const codes = allCodes();
    const free = new Set(['AAAA', 'MNOP', 'QRST', 'ZZZY', 'BCDE', 'WXYZ', 'HELP', 'GAME']);
    const taken = new Set(codes.filter((c) => !free.has(c)));
    expect(taken.size).toBe(456976 - free.size);
    const t0 = Date.now();
    const got = makeRoomCode(seeded(5), taken);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(free.has(got)).toBe(true);
    expect(taken.has(got)).toBe(false);
  });

  test('full space throws no_codes_left', () => {
    expect(() => makeRoomCode(seeded(5), new Set(allCodes()))).toThrow('no_codes_left');
  });
});

describe('uniqueName', () => {
  test('suffixes', () => {
    expect(uniqueName('Maria', [])).toBe('Maria');
    expect(uniqueName('Maria', ['Maria'])).toBe('Maria 2');
    expect(uniqueName('Maria', ['Maria', 'Maria 2'])).toBe('Maria 3');
  });
  test('case-insensitive', () => {
    expect(uniqueName('Maria', ['maria'])).toBe('Maria 2');
    expect(uniqueName('maria', ['Maria', 'Maria 2'])).toBe('maria 3');
    expect(uniqueName('Maria', ['Maria', 'maria 2'])).toBe('Maria 3');
  });
  test('whitespace-trimmed and collapsed', () => {
    expect(uniqueName('Maria', [' Maria '])).toBe('Maria 2');
    expect(uniqueName('  Maria ', [])).toBe('Maria');
    expect(uniqueName('Maria', ['Maria', 'Maria 2'].map((n) => ` ${n} `))).toBe('Maria 3');
    expect(uniqueName('Maria   Lopez', ['maria lopez'])).toBe('Maria Lopez 2');
    expect(uniqueName('Maria Lopez', ['Maria    Lopez'])).toBe('Maria Lopez 2');
  });
});

describe('shuffle', () => {
  test('permutation, deterministic, non-mutating', () => {
    const input = deck(20);
    const copy = [...input];
    const a = shuffle(input, seeded(3));
    const b = shuffle(input, seeded(3));
    expect(input).toEqual(copy);
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual([...input].sort());
    expect(a).not.toBe(input);
  });
  test('exact permutation for a fixed rng sequence (Fisher-Yates, i descending)', () => {
    const seq = [0.5, 0.2, 0.9, 0.0];
    let k = 0;
    const input = ['a', 'b', 'c', 'd', 'e'];
    const out = shuffle(input, () => seq[k++]);
    // i=4,j=2 -> a b e d c ; i=3,j=0 -> d b e a c ; i=2,j=2 -> same ; i=1,j=0 -> b d e a c
    expect(out).toEqual(['b', 'd', 'e', 'a', 'c']);
    expect(out).not.toEqual(input);
  });
  test('edge rng values stay in bounds', () => {
    const input = ['a', 'b', 'c', 'd', 'e'];
    expect(shuffle(input, () => 0)).toEqual(['b', 'c', 'd', 'e', 'a']);
    expect(shuffle(input, () => 0.999999)).toEqual(input);
    expect(shuffle(input, () => 1)).toEqual(input);
    expect(shuffle(input, () => 1).every((x) => x !== undefined)).toBe(true);
  });
  test('empty and single', () => {
    expect(shuffle([], seeded())).toEqual([]);
    expect(shuffle(['x'], seeded())).toEqual(['x']);
  });
});

describe('dealHands', () => {
  test('4 players get 8 distinct cards, none shared', () => {
    const d = deck(60);
    const { hands, deck: rest } = dealHands(d, ['a', 'b', 'c', 'd']);
    const all: string[] = [];
    for (const id of ['a', 'b', 'c', 'd']) {
      expect(hands[id]).toHaveLength(8);
      expect(new Set(hands[id]).size).toBe(8);
      all.push(...hands[id]);
    }
    expect(new Set(all).size).toBe(32);
    expect(rest).toHaveLength(28);
    expect(all.some((c) => rest.includes(c))).toBe(false);
    expect(d).toHaveLength(60);
  });
  test('too small deck throws deck_too_small', () => {
    expect(() => dealHands(deck(10), ['a', 'b'])).toThrow('deck_too_small');
  });
  test('custom hand size', () => {
    const { hands } = dealHands(deck(10), ['a', 'b'], 5);
    expect(hands.a).toHaveLength(5);
    expect(hands.b).toHaveLength(5);
  });
});

describe('refillHand', () => {
  test('draws from deck', () => {
    const r = refillHand(['h1', 'h2'], deck(10), [], seeded(), 5);
    expect(r.hand).toHaveLength(5);
    expect(r.deck).toHaveLength(7);
  });
  test('empty deck reshuffles discards, nothing lost or duplicated', () => {
    const hand = ['h1', 'h2'];
    const discards = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'];
    const r = refillHand(hand, [], discards, seeded(5), 5);
    expect(r.hand).toHaveLength(5);
    expect(r.hand.slice(0, 2)).toEqual(hand);
    const everything = [...r.hand, ...r.deck, ...r.discards];
    expect(everything.sort()).toEqual([...hand, ...discards].sort());
    expect(new Set(everything).size).toBe(everything.length);
    expect(hand).toEqual(['h1', 'h2']);
    expect(discards).toHaveLength(6);
  });
  test('partial deck then reshuffle', () => {
    const r = refillHand([], ['x1', 'x2'], ['d1', 'd2', 'd3'], seeded(2), 4);
    expect(r.hand).toHaveLength(4);
    expect(r.hand.slice(0, 2)).toEqual(['x1', 'x2']);
    const everything = [...r.hand, ...r.deck, ...r.discards];
    expect(everything.sort()).toEqual(['d1', 'd2', 'd3', 'x1', 'x2']);
  });
  test('not enough cards anywhere returns what exists', () => {
    const r = refillHand([], ['x'], [], seeded(), 3);
    expect(r.hand).toEqual(['x']);
  });
  test('full hand unchanged', () => {
    const r = refillHand(deck(8), ['z'], [], seeded());
    expect(r.hand).toHaveLength(8);
    expect(r.deck).toEqual(['z']);
  });
});

describe('nextBoss', () => {
  const order = ['a', 'b', 'c', 'd'];
  test('next connected', () => {
    expect(nextBoss(order, 'a', new Set(order))).toBe('b');
  });
  test('skips disconnected and wraps', () => {
    expect(nextBoss(order, 'c', new Set(['a', 'b', 'c']))).toBe('a');
    expect(nextBoss(order, 'a', new Set(['a', 'c', 'd']))).toBe('c');
  });
  test('null when nobody connected', () => {
    expect(nextBoss(order, 'a', new Set())).toBeNull();
  });
  test('only current boss connected returns that boss', () => {
    expect(nextBoss(order, 'b', new Set(['b']))).toBe('b');
  });
  test('current boss not in order starts from beginning', () => {
    expect(nextBoss(order, 'zzz', new Set(['b']))).toBe('b');
  });
});

describe('canPlay / winners', () => {
  test('canPlay', () => {
    expect(canPlay(2)).toBe(false);
    expect(canPlay(3)).toBe(true);
    expect(canPlay(10)).toBe(true);
  });
  test('winners', () => {
    expect(winners({ a: 2, b: 2, c: 1 })).toEqual(['a', 'b']);
    expect(winners({ a: 1 })).toEqual(['a']);
    expect(winners({})).toEqual([]);
  });
  test('winners: nobody wins at a top score of 0', () => {
    expect(winners({ a: 0, b: 0, c: 0 })).toEqual([]);
    expect(winners({ a: 0, b: 1 })).toEqual(['b']);
  });
});
