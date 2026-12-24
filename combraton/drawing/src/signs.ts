// Text that comes from an agent or a file, made safe to show: nothing in it hides or moves letters.
import { replaceUnseen } from "./unseen.ts";

const code = (sign: string) =>
  `<U+${(sign.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}>`;

const lineBreaks = /(?:\r\n|[\n\r\u0085\u2028\u2029])+/gu;

/** For a command: its lines and tabs stay; every other hidden sign, odd spaces too, is "<U+202E>". */
export const showCommand = (text: string): string => replaceUnseen(text, { anySpace: false }, code);

/** For a name of a file, where nothing may hide: line breaks and tabs are written out too. */
export const showSigns = (text: string): string => showCommand(text).replace(/[\n\t]/g, code);

/** For a sentence or a name of a step: a line break is one space, spaces of a language stay. */
export const showSentence = (text: string): string =>
  replaceUnseen(text.replace(lineBreaks, " "), { anySpace: true }, code);

/** A text on one line: all white space and line signs are one space, other hidden signs codes. */
export const oneLine = (text: string): string =>
  showSigns(text.replace(/[\s\u0085]+/gu, " ").trim());
