// How the words of the person become a quote, and whether an agent points at them.
import { asQuote, fitsWhole, oneSpace, type Said } from "@combraton/memory";

// Fewer letters stand everywhere. Only an answer can be shorter, when all of it is named.
const fewestLetters = 12;

/** Whether nothing stands in a text but questions. */
const onlyAsks = (text: string) =>
  !/\p{L}/u.test(text.replace(/(?:[^.!…。।！?？؟]|[.!…](?!\s))*[?？؟]+/gu, ""));

/**
 * All that the person wrote and chose as one quote, because no rule can tell which sentence takes
 * back another one. `null` when it is too long to be told whole, or when they typed only questions.
 */
export function wholeQuote(texts: readonly Said[]): string | null {
  const quote = asQuote(texts);
  const typed = texts.filter(({ asked, wrote }) => asked === undefined || wrote);
  return fitsWhole(quote) && typed.some(({ text }) => !onlyAsks(oneSpace(text))) ? quote : null;
}

/**
 * The same, but only when these words of an agent stand letter by letter in what the person typed or
 * in an answer that they chose. A question is never theirs.
 */
export function quoteFrom(texts: readonly Said[], words: string): string | null {
  if (!fitsWhole(words)) return null;
  // An agent often puts signs of its own around what it quotes.
  const named = oneSpace(words).replace(/^["“”„]+|["“”„]+$/gu, "");
  // One that leaves out "By the way" makes the next word begin with a capital.
  const spellings = [named, named.charAt(0).toLowerCase() + named.slice(1)];
  const isLong = [...named].length >= fewestLetters;
  const holds = ({ text, asked }: Said) => {
    const said = oneSpace(text);
    // An answer is often one word, such as "Postgres".
    if (asked !== undefined && spellings.includes(said)) return true;
    return isLong && spellings.some((spelling) => said.includes(spelling));
  };
  return texts.some(holds) ? wholeQuote(texts) : null;
}
