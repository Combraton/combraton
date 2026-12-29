// oxlint-disable effecttsgo/node-builtin-import -- Effect's own digest is an effect, and a button needs its hash at once
// The text of a message. Telegram gets plain text and a list of what is bold or a command, so no
// character in it can ever be taken as formatting.
import * as NodeCrypto from "node:crypto";

import { cleanLine, replaceUnseen } from "@combraton/drawing";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";

/** A piece of the text that looks different. Telegram counts in UTF-16, as JavaScript does. */
const Entity = Schema.Struct({
  type: Schema.Literals(["bold", "pre"]),
  offset: Schema.Int,
  length: Schema.Int,
});

/** What a message shows, without its buttons. */
export const Shown = Schema.Struct({ text: Schema.String, entities: Schema.Array(Entity) });
export type Shown = typeof Shown.Type;

/** Telegram takes 4,096 characters. The rest is for the line that is added at the end. */
export const longestText = 3800;
const longestEnding = 250;

/** Says where to read what a message leaves out. */
export const readTheRest = "Open Combraton to read the rest.";

/** The text on one line, and never longer than this. */
export function clip(text: string, longest: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= longest) return line;
  // The cut may go through the middle of an emoji, which would leave half a character.
  return `${line.slice(0, longest - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

/** A text of several lines that is cut when it is too long, and then says where the rest is. */
export function cut(text: string, longest: number): string {
  if (text.length <= longest) return text;
  const kept = text.slice(0, longest - readTheRest.length - 3).replace(/[\uD800-\uDBFF]$/, "");
  return `${kept.trimEnd()}…\n${readTheRest}`;
}

/** Puts a message together. A part that is not plain says how it looks. */
export function write(
  parts: readonly (
    | string
    | { readonly as: (typeof Entity.Type)["type"]; readonly words: string }
  )[],
): Shown {
  let text = "";
  const entities: (typeof Entity.Type)[] = [];
  for (const part of parts) {
    const words = (typeof part === "string" ? part : part.words).toWellFormed();
    if (typeof part !== "string" && words !== "") {
      entities.push({ type: part.as, offset: text.length, length: words.length });
    }
    text += words;
  }
  return { text, entities };
}

/** The same message with one more line, which says how it ended. */
export const withEnding = ({ text, entities }: Shown, ending: string): Shown => ({
  text: `${text}\n\n${clip(ending, longestEnding).toWellFormed()}`,
  entities,
});

// Stands for a moment before the number of a hidden character. It is hidden too, so a command that
// holds it itself has it replaced like any other.
const before = "\u2800";
const writtenOut = new RegExp(`(\\\\*)(?:${before}([0-9a-f]+);|u\\{)`, "gu");

/**
 * A command with every hidden character written out as `\u{...}`, apart from those that an emoji or a
 * joined letter needs. Where the command itself holds such words, its backslashes are doubled, so
 * that no two commands look the same.
 */
export const showHidden = (command: string): string =>
  replaceUnseen(
    command,
    { anySpace: false },
    (sign) => `${before}${(sign.codePointAt(0) ?? 0).toString(16)};`,
  ).replace(
    writtenOut,
    (_all, slashes: string, number?: string) =>
      `${slashes}${slashes}${number === undefined ? "u{" : `\\u{${number}}`}`,
  );

// The parts of Unicode that are kept for scripts written from right to left. Without any sign for it,
// a phone shows two such names in a row in the other order.
const fromRightToLeft =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

/** Whether a phone may show the parts of this text in another order than they are in. */
export const canTurnAround = (text: string): boolean => fromRightToLeft.test(text);

/** A name on one line without hidden characters, because anybody can choose the name of their account. */
export const plainName = (name: string): string => clip(cleanLine(name), 80);

/** A short name for what a message shows. A button holds it, so that a tap says what was read. */
export const hashOf = (shown: Shown): string =>
  NodeCrypto.createHash("sha256").update(shown.text).digest("base64url").slice(0, 12);

/** Whether two messages look the same. */
export const sameShown = (one: Shown, other: Shown): boolean =>
  one.text === other.text && Equal.equals(one.entities, other.entities);
