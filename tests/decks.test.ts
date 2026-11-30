/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';
import { sqlString, buildSeedSql } from '../scripts/build-seed';

type Deck = { questions: string[]; answers: string[] };
type Lang = 'en' | 'el';

const GREEK = /[Ͱ-Ͽἀ-῿]/;
const BLANK = '____';

function loadDeck(lang: Lang): Deck {
  const file = path.join(__dirname, '..', 'content', `${lang}.json`);
  if (!fs.existsSync(file)) {
    throw new Error(`content/${lang}.json is missing`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Deck;
}

function countBlanks(s: string): number {
  return s.split(BLANK).length - 1;
}

function duplicates(list: string[]): string[] {
  const seen = new Set<string>();
  const dups: string[] = [];
  for (const s of list) {
    const k = s.trim().toLowerCase();
    if (seen.has(k)) dups.push(s);
    seen.add(k);
  }
  return dups;
}

describe.each<Lang>(['en', 'el'])('deck %s', (lang) => {
  let deck: Deck;
  beforeAll(() => {
    deck = loadDeck(lang);
  });

  it('has the content shape { questions: string[], answers: string[] }', () => {
    expect(Array.isArray(deck.questions)).toBe(true);
    expect(Array.isArray(deck.answers)).toBe(true);
    for (const s of [...deck.questions, ...deck.answers]) {
      expect(typeof s).toBe('string');
    }
  });

  it('has at least 100 questions and 500 answers', () => {
    expect(deck.questions.length).toBeGreaterThanOrEqual(100);
    expect(deck.answers.length).toBeGreaterThanOrEqual(500);
  });

  it.each(['questions', 'answers'] as const)('%s have no empty strings', (kind) => {
    expect(deck[kind].filter((s) => s.trim() === '')).toEqual([]);
  });

  it.each(['questions', 'answers'] as const)('%s have no duplicates (case-insensitive, trimmed)', (kind) => {
    expect(duplicates(deck[kind])).toEqual([]);
  });

  it('has no string over 140 characters', () => {
    expect([...deck.questions, ...deck.answers].filter((s) => s.length > 140)).toEqual([]);
  });

  it('questions contain at most 2 blanks', () => {
    expect(deck.questions.filter((q) => countBlanks(q) > 2)).toEqual([]);
  });

  it('answers contain no blanks', () => {
    expect(deck.answers.filter((a) => a.includes(BLANK))).toEqual([]);
  });

  if (lang === 'el') {
    it('every entry contains a Greek letter', () => {
      expect([...deck.questions, ...deck.answers].filter((s) => !GREEK.test(s))).toEqual([]);
    });
  } else {
    it('no entry contains a Greek letter', () => {
      expect([...deck.questions, ...deck.answers].filter((s) => GREEK.test(s))).toEqual([]);
    });

    it('keeps at least 110 questions and 520 answers', () => {
      expect(deck.questions.length).toBeGreaterThanOrEqual(110);
      expect(deck.answers.length).toBeGreaterThanOrEqual(520);
    });

    // Many answers start with "A"/"An"/"The" and many are gerunds, so the blank
    // must be an open noun-phrase slot: no article, determiner, number or
    // inflection glued to it.
    it('questions do not supply an article, determiner or suffix around a blank', () => {
      const bad =
        /\b(a|an|the|some|any|each|every|whole|entire|another|three|my|your|his|her|our|their|captain|pot of|stop|tried)\s+____|____(s|es|ing|ed|')\b/i;
      expect(deck.questions.filter((q) => bad.test(q))).toEqual([]);
    });

    // Answers can be singular, plural or gerunds ("Hairy toes", "A goat",
    // "Crying in the shower"), so no verb that must agree may follow a blank.
    it('questions put no agreement-sensitive verb directly after a blank', () => {
      const agrees = /____\s+(is|was|are|were|has|have|does|doesn't|isn't|wasn't|sounds|looks|seems|smells|tastes|makes)\b/i;
      expect(deck.questions.filter((q) => agrees.test(q))).toEqual([]);
    });

    it('questions do not use a recipient slot that breaks with gerund answers', () => {
      const recipient = /\b(hand me|leaves everything to|thanking)\s+____/i;
      expect(deck.questions.filter((q) => recipient.test(q))).toEqual([]);
    });

    it('questions do not set a child-themed occasion', () => {
      const childish = /\b(kids?|child(ren)?|school|teen(ager)?s?|babysit\w*|playground|prom|toddlers?|santa|bedtime|goldilocks|baby shower|petting zoo)\b/i;
      expect(deck.questions.filter((q) => childish.test(q))).toEqual([]);
    });

    it('answers do not depict or imply children or child settings', () => {
      const childish = /\b(kids?|child(ren)?|school|teen(ager)?s?|babysit\w*|playground|prom|toddlers?|santa|ball pit|bouncy castle|baby shower|art class)\b/i;
      expect(deck.answers.filter((a) => childish.test(a))).toEqual([]);
    });

    it('drops cards flagged as too close to existing card-game material', () => {
      const flagged = [
        'Menopause',
        'Boobs',
        'Morning wood during a job interview',
        'Spanking',
        'Bondage',
        'A foot fetish',
        'Spooning a beanbag chair',
        'Lactose intolerance',
        'Your dad',
        'My ex',
        'Kegel exercises',
        'A golden shower',
        'Getting pegged',
        'A boner that just won\'t quit',
        'Stepping on a tiny plastic brick',
        'A haunted talking toy',
      ].map((s) => s.toLowerCase());
      expect(deck.answers.filter((a) => flagged.includes(a.trim().toLowerCase()))).toEqual([]);
    });
  }
});

describe('build-seed', () => {
  it('escapes single quotes in SQL string literals', () => {
    expect(sqlString("Grandma's secret")).toBe("'Grandma''s secret'");
    expect(sqlString("it''s")).toBe("'it''''s'");
  });

  it('builds a deterministic insert statement', () => {
    const decks = {
      en: { questions: ["What's ____?"], answers: ['A goat'] },
      el: { questions: ['Τι είναι ____;'], answers: ['Μια κατσίκα'] },
    };
    const sql = buildSeedSql(decks);
    expect(sql).toContain('generated by scripts/build-seed.ts — do not edit');
    expect(sql).toContain('insert into public.cards (language, kind, text) values');
    expect(sql).toContain("('en', 'question', 'What''s ____?')");
    expect(sql).toContain("('el', 'answer', 'Μια κατσίκα')");
    expect(sql.indexOf("'en', 'question'")).toBeLessThan(sql.indexOf("'en', 'answer'"));
    expect(sql.indexOf("'en', 'answer'")).toBeLessThan(sql.indexOf("'el', 'question'"));
    expect(sql.trimEnd().endsWith(';')).toBe(true);
    expect(buildSeedSql(decks)).toBe(sql);
  });
});
