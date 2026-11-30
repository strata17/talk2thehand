/// <reference types="node" />
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sqlString, buildSeedSql, readDeck } from '../scripts/build-seed';

const validDecks = () => ({
  en: { questions: ["What's ____?", 'Why ____?'], answers: ['A goat', "Grandma's pie"] },
  el: { questions: ['Τι είναι ____;'], answers: ['Μια κατσίκα', 'Ένας σκύλος'] },
});

describe('sqlString', () => {
  it('doubles apostrophes', () => {
    expect(sqlString("Grandma's secret")).toBe("'Grandma''s secret'");
    expect(sqlString("''")).toBe("''''''");
  });

  it('passes backslashes through unchanged (standard_conforming_strings)', () => {
    expect(sqlString('C:\\temp\\n')).toBe("'C:\\temp\\n'");
    expect(sqlString('a\\')).toBe("'a\\'");
    expect(sqlString("it\\'s")).toBe("'it\\''s'");
  });
});

describe('buildSeedSql', () => {
  it('emits rows in a deterministic order: en then el, questions then answers, file order', () => {
    const sql = buildSeedSql(validDecks());
    const rows = sql.split('\n').filter((l) => l.startsWith('  ('));
    expect(rows).toEqual([
      "  ('en', 'question', 'What''s ____?'),",
      "  ('en', 'question', 'Why ____?'),",
      "  ('en', 'answer', 'A goat'),",
      "  ('en', 'answer', 'Grandma''s pie'),",
      "  ('el', 'question', 'Τι είναι ____;'),",
      "  ('el', 'answer', 'Μια κατσίκα'),",
      "  ('el', 'answer', 'Ένας σκύλος');",
    ]);
    expect(buildSeedSql(validDecks())).toBe(sql);
  });

  it('never emits "values ;" — an empty group throws a clear error', () => {
    const decks = validDecks();
    decks.el.answers = [];
    expect(() => buildSeedSql(decks)).toThrow('empty deck: el answer');
    const decks2 = validDecks();
    decks2.en.questions = [];
    expect(() => buildSeedSql(decks2)).toThrow('empty deck: en question');
  });
});

describe('readDeck', () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'build-seed-'));
    fs.mkdirSync(path.join(root, 'content'));
  });
  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const write = (lang: string, body: string) =>
    fs.writeFileSync(path.join(root, 'content', `${lang}.json`), body, 'utf8');

  it('reads a valid deck', () => {
    write('en', JSON.stringify({ questions: ['Q ____'], answers: ['A'] }));
    expect(readDeck(root, 'en')).toEqual({ questions: ['Q ____'], answers: ['A'] });
  });

  it('throws a clear error when the file is missing', () => {
    expect(() => readDeck(root, 'el')).toThrow('missing content/el.json');
  });

  it('throws naming the file when the JSON is invalid', () => {
    write('en', '{ not json');
    expect(() => readDeck(root, 'en')).toThrow(/content\/en\.json.*invalid JSON/);
  });

  it('throws when questions or answers is not an array', () => {
    write('en', JSON.stringify({ questions: 'nope', answers: [] }));
    expect(() => readDeck(root, 'en')).toThrow(/content\/en\.json.*"questions" must be an array/);
    write('en', JSON.stringify({ questions: ['Q'] }));
    expect(() => readDeck(root, 'en')).toThrow(/content\/en\.json.*"answers" must be an array/);
    write('en', JSON.stringify(['Q']));
    expect(() => readDeck(root, 'en')).toThrow(/content\/en\.json/);
  });

  it('throws naming the file and index for a non-string or empty entry', () => {
    write('en', JSON.stringify({ questions: ['Q', 42], answers: ['A'] }));
    expect(() => readDeck(root, 'en')).toThrow('content/en.json: questions[1] must be a non-empty string');
    write('el', JSON.stringify({ questions: ['Q'], answers: ['A', 'B', '   '] }));
    expect(() => readDeck(root, 'el')).toThrow('content/el.json: answers[2] must be a non-empty string');
  });
});
