// Our screens say "chat" where the app's own sentences say "thread". Those sentences stay as they are
// in the code, and the app looks up ours in a small list. `node combraton/scripts/check-words.ts --write`
// makes that list anew, after a new release or a new sentence.
// oxlint-disable effecttsgo/node-builtin-import -- a small script that writes one file
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { type Check, readText, repositoryRoot, runChecks } from "./repository.ts";

const SENTENCES = "apps/web/src/i18n/translations/en.json";
const LIST = "apps/web/src/combraton/englishWords.json";

// The other word alone would make these wrong or odd.
const byHand: Readonly<Record<string, string>> = {
  "Open parent thread in this chat": "Open the parent chat here",
  "Ask before deleting a thread and its chat history.":
    "Ask before deleting a chat and its history.",
  // This is the number that Codex itself gives, and by which OpenAI knows it.
  "Thread ID: ": "Thread ID: ",
  "Could not copy thread ID": "Could not copy thread ID",
  "Feedback sent to OpenAI.\n\nThread ID: ": "Feedback sent to OpenAI.\n\nThread ID: ",
  "Clipboard API is unavailable while copying Codex feedback thread ID.":
    "Clipboard API is unavailable while copying Codex feedback thread ID.",
  "Failed to copy Codex feedback thread ID to the clipboard.":
    "Failed to copy Codex feedback thread ID to the clipboard.",
};

const isSearchWords = (text: string) => /^[a-z]+( [a-z]+){3,}$/.test(text);

/** The same text with our word for a chat. The words behind a search find it by both. */
export const ourWords = (text: string): string =>
  byHand[text] ??
  text.replace(/\b([Tt])hread(s?)\b/g, (word, first: string, many: string) => {
    const ours = `${first === "T" ? "C" : "c"}hat${many}`;
    return isSearchWords(text) ? `${ours} ${word}` : ours;
  });

const each = (of: object) =>
  Object.fromEntries(Object.entries(of).map(([key, one]) => [key, inPart(one)]));

// A blank is `[name]` or `[name, kind, { choice: words }]`. Its name and its choices are no words.
const inBlank = ([name, kind, ...choices]: readonly unknown[]) => [
  name,
  ...(kind === undefined ? [] : [kind]),
  ...choices.map((one) => (typeof one === "object" && one !== null ? each(one) : one)),
];

/** Our words in one sentence as the library writes it: text, or a list of text, blanks and elements. */
function inPart(part: unknown): unknown {
  if (typeof part === "string") return ourWords(part);
  if (Array.isArray(part))
    return part.map((one: unknown) => (Array.isArray(one) ? inBlank(one) : inPart(one)));
  if (typeof part !== "object" || part === null) return part;
  // An element: `c` is what stands in it, and `d.b` holds its choices.
  const { c, d, ...rest } = part as { c?: unknown; d?: { b?: object } };
  return {
    ...rest,
    ...(c === undefined ? {} : { c: inPart(c) }),
    ...(d === undefined ? {} : { d: d.b ? { ...d, b: each(d.b) } : d }),
  };
}

// Whether the words follow a number, such as "1 file" and "2 files". A browser counts in English only
// where the library says that the sentence is English, which it says of the sentences in our list.
const isCounted = (part: unknown): boolean => {
  if (typeof part !== "object" || part === null) return false;
  if (Array.isArray(part) && (part[1] === "plural" || part[1] === "selectordinal")) return true;
  return Object.values(part).some(isCounted);
};

/** The sentences that are different with our words or that count, by the key of the app's own. */
export const listOf = (sentences: object): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(sentences).flatMap(([key, sentence]) => {
      const ours = inPart(sentence);
      const isSame = NodeUtil.isDeepStrictEqual(ours, sentence);
      return isSame && !isCounted(sentence) ? [] : [[key, ours]];
    }),
  );

const listNow = (root: string) => listOf(JSON.parse(readText(root, SENTENCES)) as object);

/** Whether the list has our words for every sentence of the app, and no others. */
export const checkWords = (root: string): string[] =>
  NodeUtil.isDeepStrictEqual(JSON.parse(readText(root, LIST)), listNow(root))
    ? []
    : [
        `${LIST}: is not what the sentences of the app need. Run this script with --write, and read ` +
          "what is new in the list: a thread that is no chat belongs into `byHand`.",
      ];

/** The check of our words, as `pnpm combraton:check` runs it. */
export const wordsCheck: Check = {
  name: "words",
  rule: 'every sentence of the app that says "thread" has one of ours that says "chat"',
  find: checkWords,
};

if (import.meta.main) {
  if (process.argv.includes("--write")) {
    const list = `${JSON.stringify(listNow(repositoryRoot), null, 2)}\n`;
    NodeFS.writeFileSync(NodePath.join(repositoryRoot, LIST), list);
  } else runChecks([wordsCheck]);
}
