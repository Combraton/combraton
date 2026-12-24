// Text that comes from an agent or a file, made safe to show: nothing in it hides or moves letters.

// Control signs, signs that turn the reading direction, other line signs and signs of no width.
const hidden = /[\p{Cc}\p{Bidi_Control}\u2028\u2029\u200B\u2060\uFEFF]/gu;

const code = (sign: string) =>
  `<U+${(sign.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}>`;

/** A name of a file or a command with every hidden sign written out, such as "<U+202E>". */
export const showSigns = (text: string): string => text.replace(hidden, code);

/** A text on one line: all white space and line signs are one space, other hidden signs codes. */
export const oneLine = (text: string): string =>
  showSigns(text.replace(/[\s\u0085]+/gu, " ").trim());
