import { fillBlank } from '@/lib/text';
import { MIN_PLAYERS, canPlay } from '@/lib/rules';

describe('fillBlank', () => {
  it('lowercases a capitalised Greek answer mid-sentence', () => {
    expect(fillBlank('Η γιαγιά μου περνά τις μέρες της με ____.', 'Ένα ταψί παστίτσιο')).toBe(
      'Η γιαγιά μου περνά τις μέρες της με ένα ταψί παστίτσιο.',
    );
  });

  it('lowercases in English mid-sentence too', () => {
    expect(fillBlank('The wedding was going great until the best man mentioned ____.', 'A damp sock')).toBe(
      'The wedding was going great until the best man mentioned a damp sock.',
    );
  });

  it('keeps the capital when the blank starts the text', () => {
    expect(fillBlank('____ είναι το μυστικό μου.', 'Ένα ταψί')).toBe('Ένα ταψί είναι το μυστικό μου.');
  });

  it.each([
    ['Τι βρήκαν στο τελωνείο; ____.', 'Ένα κουτί', 'Τι βρήκαν στο τελωνείο; Ένα κουτί.'],
    ['Έφαγα. ____ ήταν υπέροχο.', 'Το φαγητό', 'Έφαγα. Το φαγητό ήταν υπέροχο.'],
    ['Το μυστικό συστατικό: ____.', 'Ένα κουτί', 'Το μυστικό συστατικό: Ένα κουτί.'],
    ['Η νέα μόδα: «____: είναι άλλο πράγμα».', 'Ένα κουτί', 'Η νέα μόδα: «Ένα κουτί: είναι άλλο πράγμα».'],
    ['Είπε "____" και έφυγε.', 'Ένα κουτί', 'Είπε "Ένα κουτί" και έφυγε.'],
    ['Είπε “____” και έφυγε.', 'Ένα κουτί', 'Είπε “Ένα κουτί” και έφυγε.'],
  ])('keeps the capital at a sentence start / after quote or colon: %s', (q, a, out) => {
    expect(fillBlank(q, a)).toBe(out);
  });

  it('does not lowercase an all-caps acronym', () => {
    expect(fillBlank('Έχασα το πούλμαν με ____.', 'ΚΤΕΛ Αττικής')).toBe('Έχασα το πούλμαν με ΚΤΕΛ Αττικής.');
    expect(fillBlank('Πήγα στο ____.', 'ΚΕΠ')).toBe('Πήγα στο ΚΕΠ.');
  });

  it('does not lowercase the English pronoun I', () => {
    expect(fillBlank('Honestly, ____.', 'I regret everything')).toBe('Honestly, I regret everything.');
  });

  it('lowercases a single capital letter word that is not an acronym', () => {
    expect(fillBlank('Με βλέπεις να ____.', 'Ο Γιάννης έρχεται')).toBe('Με βλέπεις να ο Γιάννης έρχεται.');
  });

  it('fills only the first blank and leaves questions without a blank unchanged', () => {
    expect(fillBlank('Καλύτερα ____ παρά ____.', 'Ένα')).toBe('Καλύτερα ένα παρά ____.');
    expect(fillBlank('Τι κάνεις;', 'Ένα')).toBe('Τι κάνεις;');
  });

  it('handles an empty answer', () => {
    expect(fillBlank('με ____.', '')).toBe('με .');
  });
});

describe('MIN_PLAYERS', () => {
  it('matches the engine rule canPlay', () => {
    expect(canPlay(MIN_PLAYERS)).toBe(true);
    expect(canPlay(MIN_PLAYERS - 1)).toBe(false);
  });
});
