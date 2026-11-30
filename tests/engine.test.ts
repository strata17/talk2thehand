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
});

describe('uniqueName', () => {
  test('suffixes', () => {
    expect(uniqueName('Maria', [])).toBe('Maria');
    expect(uniqueName('Maria', ['Maria'])).toBe('Maria 2');
    expect(uniqueName('Maria', ['Maria', 'Maria 2'])).toBe('Maria 3');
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
});
