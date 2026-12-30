// Where the words of an agent name a step of this drawing. Only then a name leads to its card.

/** A name in a text: where it begins, how long it is with the quotes around it, and which name it is. */
export interface FoundName {
  readonly at: number;
  readonly length: number;
  readonly name: string;
}

const isLetter = (sign: string | undefined) => sign !== undefined && /[\p{L}\p{N}_]/u.test(sign);

const closing: Readonly<Record<string, string>> = {
  '"': '"',
  "'": "'",
  "“": "”",
  "‘": "’",
  "„": "“",
  "«": "»",
};
const closers = new Set(Object.values(closing));

// A name of one word is a word of every day too, such as "Build". So it counts only when it stands out.
const isOneWord = (name: string) => !/\s/.test(name);

function foundAt(text: string, at: number, name: string, isBold: boolean): FoundName | null {
  if (!text.startsWith(name, at)) return null;
  const end = at + name.length;
  const [before, after] = [text[at - 1], text[end]];
  if (isLetter(name[0]) && isLetter(before)) return null;
  if (isLetter(name.at(-1)) && isLetter(after)) return null;
  const isQuoted =
    before !== undefined && closing[before] !== undefined && closing[before] === after;
  if (isQuoted) return { at: at - 1, length: name.length + 2, name };
  // A quote on one side only: the quoted words are longer than this name, and so they are another one.
  const isPart = (before !== undefined && before in closing) || closers.has(after ?? "");
  if (isPart || (isOneWord(name) && !(isBold && text.trim() === name))) return null;
  return { at, length: name.length, name };
}

/**
 * The names of steps in a text, from left to right. Of two names at one place the longer one counts, and
 * a name that two steps have leads nowhere. `isBold` says that the whole text stands out.
 */
export function namesIn(
  text: string,
  names: readonly string[],
  isBold: boolean,
): readonly FoundName[] {
  const single = names.filter(
    (name) => name !== "" && names.indexOf(name) === names.lastIndexOf(name),
  );
  const longestFirst = single.toSorted((one, other) => other.length - one.length);
  const found: FoundName[] = [];
  for (let at = 0; at < text.length; at += 1) {
    for (const name of longestFirst) {
      const here = foundAt(text, at, name, isBold);
      if (here === null) continue;
      found.push(here);
      at = here.at + here.length - 1;
      break;
    }
  }
  return found;
}
