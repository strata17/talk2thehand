// Pure game rules. No imports, no Deno/Node APIs. Randomness only via `rng`.

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function normalizeCode(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase();
}

export function isValidCode(code: string): boolean {
  return /^[A-Z]{4}$/.test(code);
}

export function makeRoomCode(rng: () => number, taken: Set<string>): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      const idx = Math.min(LETTERS.length - 1, Math.floor(rng() * LETTERS.length));
      code += LETTERS[idx];
    }
    if (!taken.has(code)) return code;
    // Guard against a degenerate rng (e.g. constant) looping forever.
    if (taken.size >= LETTERS.length ** 4) throw new Error('no_codes_left');
    rng = withJitter(rng, taken.size);
  }
}

// Perturbs a stuck rng deterministically so retries differ.
function withJitter(rng: () => number, salt: number): () => number {
  let n = salt + 1;
  return () => {
    n += 1;
    return (rng() + n * 0.6180339887498949) % 1;
  };
}

export function uniqueName(name: string, existing: string[]): string {
  const used = new Set(existing);
  if (!used.has(name)) return name;
  let n = 2;
  while (used.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function dealHands(
  deck: string[],
  playerIds: string[],
  handSize = 8,
): { hands: Record<string, string[]>; deck: string[] } {
  const needed = playerIds.length * handSize;
  if (deck.length < needed) throw new Error('deck_too_small');
  const hands: Record<string, string[]> = {};
  let pos = 0;
  for (const id of playerIds) {
    hands[id] = deck.slice(pos, pos + handSize);
    pos += handSize;
  }
  return { hands, deck: deck.slice(pos) };
}

export function refillHand(
  hand: string[],
  deck: string[],
  discards: string[],
  rng: () => number,
  handSize = 8,
): { hand: string[]; deck: string[]; discards: string[] } {
  const newHand = [...hand];
  let newDeck = [...deck];
  let newDiscards = [...discards];
  while (newHand.length < handSize) {
    if (newDeck.length === 0) {
      if (newDiscards.length === 0) break;
      newDeck = shuffle(newDiscards, rng);
      newDiscards = [];
    }
    newHand.push(newDeck.shift() as string);
  }
  return { hand: newHand, deck: newDeck, discards: newDiscards };
}

export function nextBoss(
  order: string[],
  currentBoss: string,
  connected: Set<string>,
): string | null {
  const n = order.length;
  if (n === 0) return null;
  const start = order.indexOf(currentBoss);
  for (let step = 1; step <= n; step++) {
    const id = order[(start + step + n) % n];
    if (connected.has(id)) return id;
  }
  return null;
}

export function canPlay(connectedCount: number): boolean {
  return connectedCount >= 3;
}

export function winners(scores: Record<string, number>): string[] {
  const ids = Object.keys(scores);
  if (ids.length === 0) return [];
  const max = Math.max(...ids.map((id) => scores[id]));
  return ids.filter((id) => scores[id] === max);
}
