// Finds signs in a text that nobody can see, but that a shell or an agent reads.
import { quoted } from "./words.ts";

// Signs that control, turn or join others, spaces of another width, and three that are drawn empty.
const hidden = String.raw`(?![\n\t ])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Z}\p{Default_Ignorable_Code_Point}\u2800\u{1d159}\u{13441}\u{13442}]`;

// An emoji may need a second sign that gives it its colours, or one that joins it to the next emoji.
const picture = String.raw`\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?`;
const emoji = String.raw`${picture}(?:\u200d${picture})*|[0-9#*]\ufe0f\u20e3`;

// In these scripts a word is written wrong without the sign that joins or parts two letters.
const joined = `[${["Arab", "Syrc", "Mong", "Deva", "Beng", "Guru", "Gujr", "Orya", "Taml", "Telu", "Knda", "Mlym", "Sinh", "Khmr", "Mymr"].map((script) => String.raw`\p{Script_Extensions=${script}}`).join("")}]`;
const joiner = String.raw`(?<=${joined})[\u200c\u200d](?=${joined})`;

const signs = new RegExp(`${emoji}|${joiner}|(?<hidden>${hidden})`, "gu");
const spaceOrLine = /[\p{Z}\r\u0085]/u;
const newLine = /[\p{Zl}\p{Zp}\u0085]/u;

const insteadOf = (sign: string) => {
  if (newLine.test(sign)) return "Press Enter there instead.";
  return /\p{Zs}/u.test(sign) ? "Type an ordinary space there instead." : "Delete it there.";
};

/** Names the place in a text for a sentence, by the last word before it. */
export function placeAt(text: string, index: number): string {
  const before = text.slice(Math.max(0, index - 200), index);
  const word = before.match(/[^\s"'`]+/gu)?.at(-1);
  return word === undefined ? "at the start" : `after ${quoted([...word].slice(-30).join(""))}`;
}

/**
 * The first sign that nobody can see: its number, its place and what to do. `null` when there is
 * none. With `anySpace`, spaces and line ends of every kind are fine, as in ordinary writing.
 */
export function unseenIn(
  text: string,
  { anySpace }: { readonly anySpace: boolean },
): { readonly where: string; readonly instead: string } | null {
  for (const { groups, index } of text.matchAll(signs)) {
    const sign = groups?.["hidden"];
    if (sign === undefined || (anySpace && spaceOrLine.test(sign))) continue;
    const number = (sign.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
    return { where: `U+${number} ${placeAt(text, index)}`, instead: insteadOf(sign) };
  }
  return null;
}

/**
 * The text with every sign that nobody can see replaced, each for itself: written out for a person,
 * or deleted. With `anySpace`, spaces and line ends of every kind stay as they are.
 */
export function replaceUnseen(
  text: string,
  { anySpace }: { readonly anySpace: boolean },
  instead: (sign: string) => string,
): string {
  return text.replace(signs, (found, sign: string | undefined) =>
    sign === undefined || (anySpace && spaceOrLine.test(sign)) ? found : instead(sign),
  );
}
