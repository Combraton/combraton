// Knows where a word ends in every language, also in those that write without spaces.
const segmenter = new Intl.Segmenter("und", { granularity: "word" });

/** The words of a text without signs. The index and a search use this one way, so that they agree. */
export const wordsOf = (text: string): string[] =>
  [...segmenter.segment(text.normalize("NFKC"))]
    .filter((part) => part.isWordLike)
    .flatMap((part) => part.segment.split(/[^\p{L}\p{N}\p{M}]+/u))
    .filter((word) => word !== "");

// Words that stand in almost every English goal and say nothing about it.
const emptyWords = new Set(
  "a an and are as at be by do does for from has have how if in into is it its make not of on or our so that the their then there this to use was we what when where which will with you your".split(
    " ",
  ),
);

/** How many different words of a goal are searched. */
export const mostWords = 100;

/** The different words of a goal that are worth a search. */
export const searchWords = (goal: string): string[] => [
  ...new Set(
    wordsOf(goal)
      .map((word) => word.toLowerCase())
      .filter((word) => !emptyWords.has(word)),
  ),
];

/**
 * A search for any of these words, in the language of SQLite's full text search. The quotes make
 * every word plain text. From four letters on, a word also finds longer words that start with it.
 */
export const searchQuery = (words: readonly string[]): string =>
  words.length === 0
    ? '""'
    : words.map((word) => `"${word}"${[...word].length < 4 ? "" : "*"}`).join(" OR ");

/** One form for texts that differ only in spaces and capitals. */
export const sameText = (text: string): string =>
  text.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");

/** A list as one value, because SQLite takes only a limited number of values. */
export const asList = (values: Iterable<string>): string => JSON.stringify([...values]);
