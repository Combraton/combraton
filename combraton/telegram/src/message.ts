// The text of a message. Telegram gets plain text and a list of what is bold or a command, so no
// character in it can ever be taken as formatting.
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

const readTheRest = "Open Combraton to read the rest.";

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

// Characters that a phone does not show, or that change the order of the letters around them.
const hidden =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]|[\u{E0000}-\u{E0FFF}]/gu;

/** A command with every hidden character written out, so that it cannot look like another one. */
export const showHidden = (command: string): string =>
  command.replace(hidden, (one) => `\\u{${(one.codePointAt(0) ?? 0).toString(16)}}`);

/** A name without hidden characters, because anybody can choose the name of their account. */
export const plainName = (name: string): string => clip(name.replace(hidden, ""), 80);

/** Whether two messages look the same. */
export const sameShown = (one: Shown, other: Shown): boolean =>
  one.text === other.text && Equal.equals(one.entities, other.entities);
