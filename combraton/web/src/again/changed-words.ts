// Which words of a command are other ones than before, so that they stand out.

const wordsOf = (command: string) => command.split(/\s+/);

/**
 * The places of the words in `command` that `other` does not have: all between what both begin with
 * and what both end with.
 */
export function changedWords(command: string, other: string): ReadonlySet<number> {
  const [words, others] = [wordsOf(command), wordsOf(other)];
  const shorter = Math.min(words.length, others.length);
  let start = 0;
  while (start < shorter && words[start] === others[start]) start += 1;
  let end = 0;
  while (end < shorter - start && words.at(-1 - end) === others.at(-1 - end)) end += 1;
  return new Set(words.map((_, at) => at).slice(start, words.length - end));
}
