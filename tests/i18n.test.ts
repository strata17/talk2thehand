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

  it.each(['en', 'el'])('home.create and home.join are non-empty in %s', (lng) => {
    expect(i18n.t('home.create', { lng }).length).toBeGreaterThan(0);
    expect(i18n.t('home.create', { lng })).not.toBe('home.create');
    expect(i18n.t('home.join', { lng })).not.toBe('home.join');
  });

  it('el strings are Greek, not copies of en', () => {
    expect(i18n.t('home.create', { lng: 'el' })).not.toBe(i18n.t('home.create', { lng: 'en' }));
    expect(i18n.t('home.create', { lng: 'el' })).toMatch(/[Ͱ-Ͽ]/);
  });
});
