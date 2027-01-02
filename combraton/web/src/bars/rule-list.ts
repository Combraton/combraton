// The rules of the checker in the words of the person who reads the drawing, and what it found.
import { emptyBlanks, MOST_STEPS, type Problem, type RuleId, rules } from "@combraton/drawing";

import { problemKey } from "../edit/checks.ts";
import type { Drawing } from "../edit/drawing-store.ts";

// Said as what is true when the rule is met. Rule 0 is the reading itself, which every drawing on the
// screen has passed, and rule 19 only the server can check.
const sentences: Readonly<Record<RuleId, string>> = {
  0: "The drawing can be read.",
  1: "Every step has a name and says what to do, and the drawing has a name.",
  2: "No two steps have the same name.",
  3: "Every arrow comes from a step that is in the drawing.",
  4: "No arrows lead in a circle. Only a loop goes back.",
  5: "At least one step can start.",
  6: "A loop goes from a review or a check back to an earlier step that changes files.",
  7: "Every loop has an end: it goes back at most 5 times.",
  8: "Two steps that change files never work at the same time.",
  9: "After every step that changes files comes a check or a review.",
  10: "Every question offers at least two answers. One lets the work go on, unless it is the last step.",
  11: "Everything that you have to fill in is asked for, and is used somewhere.",
  12: `There are at most ${MOST_STEPS} steps, without your chat.`,
  13: "Where the checker sees that a step publishes, deploys, or deletes something outside the project, you are asked first. It can miss one.",
  14: "There is a summary, with at most 40 words.",
  15: "The names of the steps are short and plain, with 2 to 5 words.",
  16: "Every agent and review says in a few words what it hands on.",
  17: "At most 3 steps stand side by side.",
  18: "Nothing is hidden: no signs that could hide something, and no command that is pushed out of sight.",
  19: "The model of a step belongs to its agent.",
  20: "The effort of a step is one that its agent gets.",
};

// Broken by a person's drawing, these are only worth a look.
const reading: ReadonlySet<RuleId> = new Set([14, 15, 16, 17]);

/** Whether a problem is only about how easily the drawing reads, and changes nothing in a run. */
export const isReading = ({ rule }: Problem): boolean => reading.has(rule);

/** What a mistake in a drawing keeps from happening. */
export type Until = "run" | "saved";

/** The end of a sentence about it: "before it can …". */
export const untilWords: Readonly<Record<Until, string>> = { run: "run", saved: "be saved" };

/** How much keeps the drawing from running, a missing answer of the person included. */
export const toFixWords = (count: number, until: Until = "run"): string =>
  `${count === 1 ? "1 thing" : `${count} things`} to fix before it can ${untilWords[until]}.`;

/** One rule in the list, with what was found against it. */
export interface RuleResult {
  readonly number: RuleId;
  readonly sentence: string;
  readonly problems: readonly Problem[];
}

/** Every rule the checker ran, in two groups: what must be right before a run, and what is a hint. */
export function resultsOf(problems: readonly Problem[]): {
  readonly must: readonly RuleResult[];
  readonly look: readonly RuleResult[];
} {
  const result = (number: RuleId): RuleResult => ({
    number,
    sentence: sentences[number],
    problems: problems.filter(({ rule }) => rule === number),
  });
  const all = rules.map(({ number }) => result(number));
  const models = result(19);
  const mustFixModel = models.problems.some(({ level }) => level === "mustFix");
  const found = models.problems.length > 0 ? [models] : [];
  const efforts = result(20);
  const foundEfforts = efforts.problems.length > 0 ? [efforts] : [];
  return {
    must: [...all.filter(({ number }) => !reading.has(number)), ...(mustFixModel ? found : [])],
    look: [
      ...all.filter(({ number }) => reading.has(number)),
      ...(mustFixModel ? [] : found),
      ...foundEfforts,
    ],
  };
}

/** What the strip says of all rules together. The numbers are counted, never written down. */
export function checkedSentence(problems: readonly Problem[]): string {
  const broken = new Set(problems.flatMap(({ level, rule }) => (level === "mustFix" ? rule : [])));
  if (broken.size === 1) return "1 rule is broken.";
  if (broken.size > 1) return `${broken.size} rules are broken.`;
  const rest = problems.length > 0 ? "nothing is broken." : "all passed.";
  return `${rules.length} rules checked, ${rest}`;
}

/** The same in as few words as a heading or a link has room for: "2 of 18 rules are broken". */
export function rulesWords(problems: readonly Problem[]): string {
  const { must, look } = resultsOf(problems);
  const all = must.length + look.length;
  const broken = must.filter((one) => one.problems.some(({ level }) => level === "mustFix")).length;
  if (broken > 0) return `${broken} of ${all} rules ${broken === 1 ? "is" : "are"} broken`;
  const looks = problems.length;
  return looks === 0 ? `${all} rules passed` : `${all} rules checked, ${looks} worth a look`;
}

/** What is not broken of them: "16 rules passed". */
export function passedWords(problems: readonly Problem[]): string {
  const { must, look } = resultsOf(problems);
  const passed = [...must, ...look].filter((one) => one.problems.length === 0).length;
  const looks = problems.filter(({ level }) => level === "look").length;
  return `${passed} rules passed${looks === 0 ? "" : `, ${looks} worth a look`}`;
}

/** The problems by what the person has to do with them. */
interface SortedProblems {
  /** An answer of the person is still missing. That is no mistake in the drawing. */
  readonly missing: readonly Problem[];
  /** Keeps the drawing from running. */
  readonly broken: readonly Problem[];
  readonly looks: readonly Problem[];
}

/** Tells the person's missing answers apart from what is wrong with the drawing itself. */
export function sortProblems(
  problems: readonly Problem[],
  { workflow, values }: Drawing,
): SortedProblems {
  const empty = new Set(emptyBlanks(workflow, values).map(problemKey));
  const must = problems.filter(({ level }) => level === "mustFix");
  return {
    missing: must.filter((problem) => empty.has(problemKey(problem))),
    broken: must.filter((problem) => !empty.has(problemKey(problem))),
    looks: problems.filter(({ level }) => level === "look"),
  };
}
