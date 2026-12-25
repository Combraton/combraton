// How all that a person wrote for one run stands in one quote, and how it comes apart again.

/** Something that the person said, in the order in which they said it. */
export interface Said {
  readonly text: string;
  /** The question that it answers. An agent or a template wrote that, never the person. */
  readonly asked?: string | undefined;
  /** They typed this answer. Without it, they only chose one that an agent or a template wrote. */
  readonly wrote?: true | undefined;
}

/** Letters that nobody sees, without the two joiners that Hindi and emoji need. */
export const invisible = /(?![\u200C\u200D])\p{Cf}/gu;

/** The text on one line, with one space between its words. */
export const oneSpace = (text: string): string => text.replace(/\s+/gu, " ").trim();

// Every bracket, but not the low quote signs of German, and every sign that looks like a colon.
const opening = /(?![\u201A\u201E])\p{Ps}/gu;
const closing = /\p{Pe}/gu;
const colons =
  /[:\u02D0\u02F8\u0589\u05C3\u1361\u16EC\u1804\u205A\u2236\uA789\uFE13\uFE30\uFE55\uFF1A]/gu;

// What the person did not type must not look like our marks.
const withoutMarks = (text: string) =>
  oneSpace(text.replace(invisible, ""))
    .replace(opening, "(")
    .replace(closing, ")")
    .replace(colons, ".");

const later = (text: string) => `[Later:] ${oneSpace(text)}`;

/**
 * All of it as one quote. What stands in square brackets is ours. It shows that "Stop, I meant
 * Postgres." came later, and which words the person did not type.
 */
export const asQuote = (said: readonly Said[]): string =>
  said
    .map(({ text, asked, wrote }, place) => {
      if (asked === undefined) return place === 0 ? oneSpace(text) : later(text);
      const answer = wrote ? `Wrote: ${oneSpace(text)}` : `Chose: ${withoutMarks(text)}`;
      return `[Asked: ${withoutMarks(asked)} ${answer}]`;
    })
    .join(" ");

/** The quote with these texts after it. */
export const withLater = (quote: string, texts: readonly string[]): string =>
  [quote, ...texts.map(later)].join(" ");

/** The goal and each message of a quote. An answer stays together with its question. */
export const messagesIn = (quote: string): readonly string[] =>
  quote.split(/ (?=\[(?:Later:\]|Asked: ))/u).map((one) => one.replace(/^\[Later:\] /u, ""));
