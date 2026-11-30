import en from '../src/i18n/en.json';
import el from '../src/i18n/el.json';
import i18n from '../src/i18n';

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object'
      ? keys(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe('i18n', () => {
  it('en and el have identical key sets', () => {
    expect(keys(el).sort()).toEqual(keys(en).sort());
  });

  it('includes required error keys', () => {
    const k = keys(en);
    for (const e of ['unknown_code', 'game_in_progress', 'not_in_hand', 'already_submitted', 'not_boss', 'not_host', 'not_enough_players']) {
      expect(k).toContain(`errors.${e}`);
    }
  });

  it('default language is en', () => {
    expect(i18n.language).toBe('en');
  });

  const flat = (obj: Record<string, unknown>): Record<string, string> =>
    Object.fromEntries(
      keys(obj).map((k) => [k, k.split('.').reduce<any>((o, p) => o[p], obj) as string]),
    );
  const enFlat = flat(en);
  const elFlat = flat(el);
  // Keys whose el value may equal en / lack Greek letters.
  // home.title: the brand name "Hand Talk Party" is intentionally not translated.
  // home.language_en / home.language_el: language names are shown as endonyms
  // ("English", "Ελληνικά") in both UI languages, so they are identical by design.
  const BRAND_ALLOWLIST = new Set(['home.title', 'home.language_en', 'home.language_el']);
  const placeholders = (v: string) => [...new Set(v.match(/\{\{\s*\w+\s*\}\}/g) ?? [])].sort();

  it.each(Object.keys(enFlat))('%s is translated, Greek and placeholder-consistent', (key) => {
    const e = enFlat[key];
    const g = elFlat[key];
    expect(typeof e).toBe('string');
    expect(typeof g).toBe('string');
    expect(e.trim().length).toBeGreaterThan(0);
    expect(g.trim().length).toBeGreaterThan(0);
    if (!BRAND_ALLOWLIST.has(key)) {
      expect(g).not.toBe(e);
      expect(g).toMatch(/[\u0370-\u03FF\u1F00-\u1FFF]/);
    }
    expect(placeholders(g)).toEqual(placeholders(e));
  });

  it.each(['en', 'el'])('i18n.t resolves home.create and home.join in %s', (lng) => {
    expect(i18n.t('home.create', { lng })).not.toBe('home.create');
    expect(i18n.t('home.join', { lng })).not.toBe('home.join');
  });
});
