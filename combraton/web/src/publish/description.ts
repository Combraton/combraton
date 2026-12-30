// The first words of a commit and of a pull request, made from the receipt. The person reads them and
// can change them before anybody else gets them. They leave out what only this computer knows: folders,
// names of chats, what was said there, and the notes of the project's memory.
import {
  commandLimit,
  costLine,
  hidden,
  isChatCard,
  linesOf,
  oneLine,
  timeLine,
} from "@combraton/drawing";
import type { Receipt, RunView } from "@combraton/drawing/views";

import { answersGiven, doneLines, noteName } from "../receipt/account.ts";
import { counted } from "../receipt/words.ts";
import { type Hide, hiderOf } from "./hide.ts";
import { asCode, asWords } from "./markdown.ts";

/** What the words are made from. */
export interface Told {
  /** What the work is called. */
  readonly title: string;
  /** Whether it grew from a chat. Then the goal holds what was said there, which is nobody else's. */
  readonly fromChat: boolean;
  readonly receipt: Receipt;
  readonly run: RunView;
  readonly files: number;
  /** What nobody can prove about the branch, which can be more than the receipt says. */
  readonly notProved: readonly string[];
  readonly hide: Hide;
  readonly home: string | null;
}

// Every text that goes in, as it came, so that a name which one of them tells is hidden in all.
const textsOf = ({ title, receipt, run, notProved }: Told) => [
  title,
  receipt.asked,
  ...receipt.done.flatMap(({ name, line }) => [name, line]),
  ...receipt.proved.flatMap(({ name, command, line }) => [name, command, line]),
  ...notProved,
  run.branchedFrom?.note ?? "",
];

// Without the square brackets, which would be a part of a link in Markdown.
const gone = "(hidden)";

const hiderFor = (told: Told) => hiderOf(textsOf(told), told.hide, told.home);

const LONGEST_TITLE = 100;

const cut = (words: string) =>
  words.length <= LONGEST_TITLE
    ? words
    : `${words.slice(0, LONGEST_TITLE - 1).replace(/\s+\S*$/, "")}…`;

/** One line that says what changed: the title of a pull request, and what its commit says. */
export function titleFrom(told: Told): string {
  const hider = hiderFor(told);
  const plain = (text: string) =>
    oneLine(hider(text))
      .replaceAll(hidden, " ")
      // These call a person or name an issue, also in a commit.
      .replace(/[@#]|\bGH-(?=\d)|\b[a-z][a-z+.-]*:\/\//gi, "")
      .replace(/\s+/g, " ")
      .trim();
  const goal = told.fromChat ? "" : (linesOf(told.receipt.asked)[0] ?? "");
  const found = [told.title, goal].map(plain).find((words) => /[\p{L}\p{N}]{2}/u.test(words));
  return found === undefined ? `Change ${counted(told.files, "file")}` : cut(found);
}

/** The steps whose line says what was said in the person's own chat, by their names. */
const chatLines = ({ steps, workflow }: RunView, { chatSteps }: Hide): ReadonlySet<string> => {
  // One that a review sent back was done again in this run, and then its line tells of that.
  const taken = new Set(steps.flatMap(({ stepId, reused }) => (reused ? [stepId] : [])));
  const isChat = (id: string) => chatSteps.includes(id) && taken.has(id);
  return new Set(
    workflow.steps.filter((step) => isChatCard(step) || isChat(step.id)).map(({ name }) => name),
  );
};

// Who reads this is not the person who ran it.
const byAuthor = (sentence: string) => sentence.replace(/^You (?=[a-z])/, "The author ");

const part = (title: string, lines: readonly string[], empty: string) =>
  `### ${title}\n\n${lines.length === 0 ? empty : lines.map((line) => `- ${line}`).join("\n")}`;

/** The receipt as the description of a pull request, in the parts and the order of the receipt. */
export function descriptionFrom(told: Told): string {
  const { receipt, run, files, notProved } = told;
  const hide = hiderFor(told);
  const hider = (text: string) => hide(text).replaceAll(hidden, gone);
  const words = (text: string) => asWords(oneLine(hider(text)).trim());
  const named = ({ name, line }: { readonly name: string; readonly line: string }) =>
    line.trim() === "" ? words(name) : `${words(name)}: ${words(byAuthor(line))}`;
  const answers = answersGiven(receipt, run).map((one) =>
    one.name === noteName ? { ...one, name: "Asked for in the second try" } : one,
  );
  const chats = chatLines(run, told.hide);
  const done = doneLines(receipt, run).filter(({ name }) => !chats.has(name));
  const goal = told.fromChat ? titleFrom(told) : receipt.asked;
  const asked = linesOf(goal).map((line) => `> ${words(line)}`.trimEnd());
  const proved = receipt.proved.map(
    ({ name, command, line }) => `${named({ name, line })} ${asCode(oneLine(hider(command)))}`,
  );
  const open = notProved.map((one) => words(byAuthor(one)));
  const isProved = receipt.proved.length > 0;
  const own = run.path === "second" ? " Only the steps of the second try are counted." : "";
  return [
    `### Asked\n\n${asked.join("\n")}`,
    part("Done", [...done.map(named), `${counted(files, "file")} changed.`], ""),
    part("Proved", proved, "Nothing. No command checked the result."),
    part("Not proved", open, isProved ? commandLimit : "No command checked this work."),
    ...(isProved && open.length > 0 ? [commandLimit] : []),
    part("Decisions", answers.map(named), "None."),
    `### Cost and time\n\n${costLine(receipt)} ${timeLine(receipt.milliseconds)}${own}`,
  ].join("\n\n");
}
