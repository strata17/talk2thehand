// Pure game rules. No imports, no Deno/Node APIs. Randomness only via `rng`.

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function normalizeCode(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase();
}

export function isValidCode(code: string): boolean {
  return /^[A-Z]{4}$/.test(code);
}

// Distinct irrational steps per letter position so jittered attempts cover the whole code space.
const STEPS = [0.6180339887498949, 0.4142135623730951, 0.7320508075688772, 0.6457513110645906];
const MAX_ATTEMPTS = 5_000_000;

export function makeRoomCode(rng: () => number, taken: Set<string>): string {
  if (taken.size >= LETTERS.length ** 4) throw new Error('no_codes_left');
  // Flat retry loop. The first attempt uses the raw rng; later attempts add a
  // deterministic per-position irrational jitter so a stuck/constant rng still varies.
  const salt = taken.size;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      let r = rng();
      if (attempt > 0) {
        r = (r + (salt + attempt) * STEPS[i]) % 1;
      }
      code += LETTERS[Math.min(LETTERS.length - 1, Math.floor(r * LETTERS.length))];
    }
    if (!taken.has(code)) return code;
  }
  throw new Error('no_codes_left');
}

// Case-insensitive, whitespace-trimmed/collapsed comparison; returns the cleaned base name (+ suffix).
export function uniqueName(name: string, existing: string[]): string {
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
  const base = clean(name);
  const used = new Set(existing.map((e) => clean(e).toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  let n = 2;
  while (used.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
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

// Ids tied for the highest score; empty when there are no scores or the top score is 0.
export function winners(scores: Record<string, number>): string[] {
  const ids = Object.keys(scores);
  if (ids.length === 0) return [];
  const max = Math.max(...ids.map((id) => scores[id]));
  if (max <= 0) return [];
  return ids.filter((id) => scores[id] === max);
}
