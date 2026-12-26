// Finds signs in a text that nobody can see, but that a shell or an agent reads.
import { quoted } from "./words.ts";

// Signs that control, turn or join others, spaces of another width, numbers that are no sign, and
// four that are drawn empty.
const hidden = String.raw`[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Z}\p{Default_Ignorable_Code_Point}\u2800\u{1d159}\u{13441}\u{13442}\u{16fe4}]`;

// An emoji may need a second sign that gives it its colours, or one that joins it to the next emoji.
const emoji = (second: string) => {
  const picture = String.raw`\p{Extended_Pictographic}(?:${second}|\p{Emoji_Modifier})?`;
  return String.raw`${picture}(?:\u200d${picture})*|[0-9#*]\ufe0f\u20e3`;
};

// In these scripts a word is written wrong without the sign that joins or parts two letters.
const joined = `[${["Arab", "Syrc", "Mong", "Deva", "Beng", "Guru", "Gujr", "Orya", "Taml", "Telu", "Knda", "Mlym", "Sinh", "Khmr", "Mymr"].map((script) => String.raw`\p{Script_Extensions=${script}}`).join("")}]`;
const joiner = String.raw`[\u200c\u200d]`;

// What a command may have. Everything else that is hidden in it must go.
const inCommands = [emoji(String.raw`\ufe0f`), `(?<=${joined})${joiner}(?=${joined})`];

// Signs that come along with copied text and hide nothing, as long as they are alone.
const mark = String.raw`[\u200b\u200e\u200f\u061c\ufeff\u00ad\u2060]`;
// England, Scotland and Wales: a black flag and the letters "gbeng", "gbsct" or "gbwls" as tags.
const flag = String.raw`\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}`;

// What ordinary writing may have. A joiner may stand between two scripts, as in "PDF" with an ending.
const inWriting = [
  flag,
  emoji(String.raw`[\ufe0e\ufe0f]`),
  `(?<=${joined})${joiner}(?!${joiner})`,
  `(?<!${joiner})${joiner}(?=${joined})`,
  // Mongolian and Japanese letters have other forms, chosen by a sign right after them.
  String.raw`(?<=(?=\p{L})\p{Script=Mongolian})[\u180b-\u180f]`,
  String.raw`(?<=\p{Script=Han})[\ufe00-\ufe02\u{e0100}-\u{e01ef}]`,
  `(?<!${mark})${mark}(?!${mark})`,
];

const find = (fine: readonly string[], spaces: string) =>
  new RegExp(`${fine.join("|")}|(?!${spaces})(?<hidden>${hidden})`, "gu");
const signsInCommand = find(inCommands, String.raw`[\n\t ]`);
const signsInWriting = find(inWriting, String.raw`[\n\t\r\u0085\p{Z}]`);

/** With `anySpace` a text is ordinary writing. Without it, it is a command or a name of a file. */
interface Kind {
  readonly anySpace: boolean;
}
const signsIn = ({ anySpace }: Kind) => (anySpace ? signsInWriting : signsInCommand);

const isNewLine = (sign: string) => /[\p{Zl}\p{Zp}\u0085]/u.test(sign);
const isSpace = (sign: string) => /\p{Zs}/u.test(sign);

const insteadOf = (sign: string) => {
  if (isNewLine(sign)) return "Press Enter there instead.";
  return isSpace(sign) ? "Type an ordinary space there instead." : "Delete it there.";
};

/** Names the place in a text for a sentence, by the last word before it. */
export function placeAt(text: string, index: number): string {
  const before = text.slice(Math.max(0, index - 200), index);
  const word = before.match(/[^\s"'`]+/gu)?.at(-1);
  return word === undefined ? "at the start" : `after ${quoted([...word].slice(-30).join(""))}`;
}

/**
 * The first sign that nobody can see: its number, its place and what to do. `null` when there is
 * none. In ordinary writing every space is fine, and what a language needs, and one mark alone.
 */
export function unseenIn(
  text: string,
  kind: Kind,
): { readonly where: string; readonly instead: string } | null {
  for (const { groups, index } of text.matchAll(signsIn(kind))) {
    const sign = groups?.["hidden"];
    if (sign === undefined) continue;
    const number = (sign.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
    return { where: `U+${number} ${placeAt(text, index)}`, instead: insteadOf(sign) };
  }
  return null;
}

/**
 * The text with every sign replaced that `unseenIn` finds, each for itself: written out for a
 * person, or deleted.
 */
export function replaceUnseen(text: string, kind: Kind, instead: (sign: string) => string): string {
  return text.replace(signsIn(kind), (found, sign: string | undefined) =>
    sign === undefined ? found : instead(sign),
  );
}

/** The text as `unseenIn` asks for it: with ordinary spaces and lines, and no other hidden sign. */
export const withoutUnseen = (text: string, kind: Kind): string =>
  replaceUnseen(text, kind, (sign) => (isNewLine(sign) ? "\n" : isSpace(sign) ? " " : ""));

/** What the person wrote, as it is saved: with its lines and spaces, and nothing that nobody sees. */
export const cleanText = (text: string): string => withoutUnseen(text, { anySpace: true }).trim();

const marks = new RegExp(mark, "gu");

/** What an agent wrote down, as it is saved: on one line, and without any sign that nobody sees. */
export const cleanLine = (text: string): string =>
  withoutUnseen(text, { anySpace: true })
    .replace(marks, "")
    .replace(/[\s\u0085]+/gu, " ")
    .trim();

/**
 * The person's answers as they are saved: without the marks that come along with copied text. They
 * mean nothing there, and an answer can become a part of a command.
 */
export const cleanAnswers = (
  values: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(values).map(([id, value]) => [id, value.replace(marks, "")]));
