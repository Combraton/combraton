// Text that comes from an agent or a file, made safe to show: nothing in it hides or moves letters.
import { replaceUnseen } from "./unseen.ts";

const code = (sign: string) =>
  `<U+${(sign.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}>`;

/** Writes out every sign that nobody can see, odd spaces and line breaks too, as "<U+202E>". */
export const showSigns = (text: string): string =>
  replaceUnseen(text, { anySpace: false }, code).replace(/[\n\t]/g, code);

/** A text on one line: all white space and line signs are one space, other hidden signs codes. */
export const oneLine = (text: string): string =>
  showSigns(text.replace(/[\s\u0085]+/gu, " ").trim());
