const BLANK = /_{3,}/;
const SENTENCE_END = /[.!?…;]$/; // ';' is the Greek question mark
const OPENING_QUOTE = /[«"“„‘]$/;

const isCased = (c: string) => c.toLowerCase() !== c.toUpperCase();
const isUpper = (c: string) => isCased(c) && c === c.toUpperCase();

/**
 * Fills the first blank ("____") of `question` with `answer`.
 *
 * Answers are written as stand-alone, capitalised phrases. When the blank sits
 * mid-sentence the first letter is lowercased ("με Ένα ταψί" -> "με ένα ταψί"),
 * except when the blank starts the text/sentence, follows an opening quote
 * («, ", “) or a colon, or when the answer starts with an acronym (first two
 * letters uppercase, e.g. ΚΤΕΛ) or the English pronoun "I".
 * Known limitation: a mid-sentence proper noun ("Γιάννη") is lowercased too.
 * A question without a blank is returned unchanged.
 */
export function fillBlank(question: string, answer: string): string {
  const m = BLANK.exec(question);
  if (!m) return question;
  const before = question.slice(0, m.index);
  const after = question.slice(m.index + m[0].length);
  const lead = before.trimEnd();

  const keepCase =
    lead === '' ||
    SENTENCE_END.test(lead) ||
    OPENING_QUOTE.test(lead) ||
    lead.endsWith(':') ||
    startsWithAcronymOrI(answer);

  const first = answer.charAt(0);
  const filled = keepCase || !first ? answer : first.toLowerCase() + answer.slice(1);
  return before + filled + after;
}

function startsWithAcronymOrI(answer: string): boolean {
  const [a, b] = [answer.charAt(0), answer.charAt(1)];
  if (isUpper(a) && isUpper(b)) return true;
  return a === 'I' && !isCased(b);
}
