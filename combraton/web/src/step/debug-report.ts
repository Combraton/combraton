// The text a person copies to ask someone for help. It goes out of the app, so `secrets.ts` hides
// what may open a door or name the person, and the person reads it before it goes.
import type { StepDetails } from "@combraton/drawing/views";

import type { ChatProblem } from "../host.ts";
import { lastLines } from "./output.ts";
import { problemSentence } from "./problem-sentence.ts";
import { safeText } from "./safe-text.ts";

/** What a report is written from. */
export interface ReportFacts {
  readonly goal: string;
  readonly step: string;
  /** The agent or "a command". */
  readonly who: string;
  readonly round: number;
  /** The state word of the step and its line. */
  readonly state: string;
  readonly line: string;
  readonly warning: string | null;
  readonly brief: string | null;
  readonly command: StepDetails["command"];
  readonly problems: readonly ChatProblem[];
  /** All of the chat was there to look through. */
  readonly whole: boolean;
  readonly versions: string;
  /** The person's home folder, when the app knows it. Its name is hidden everywhere. */
  readonly home: string | null;
}

/** How many problems and lines a report takes: enough to see the failure, short enough to send. */
const MOST_PROBLEMS = 5;
const MOST_LINES = 40;

function failures(
  { command }: ReportFacts,
  problems: ReportFacts["problems"],
  clean: (text: string) => string,
) {
  const told = problems.slice(-MOST_PROBLEMS).map((one) => `- ${problemSentence(one)}`);
  if (command === null) return told;
  const code = command.exitCode === null ? "did not run to its end" : `exit ${command.exitCode}`;
  return [...told, `- Command: ${clean(command.command)} (${code})`];
}

function write(facts: ReportFacts, clean: (text: string) => string): string {
  const { goal, step, who, round, state, line, warning, brief, command } = facts;
  const problems = facts.problems.map((one) => ({
    ...one,
    subject: clean(one.subject),
    output: one.output && clean(one.output),
  }));
  const failed = failures(facts, problems, clean);
  const where = facts.whole ? "" : ", in the part of the chat that was loaded";
  const output =
    (command && clean(command.output)) ?? problems.findLast((one) => one.output)?.output ?? null;
  const parts = [
    `Goal: ${clean(goal)}`,
    `Step: ${clean(step)} (${who}), round ${round}`,
    `State: ${state}. ${clean(line)}`.trimEnd(),
    warning === null ? null : `Warning: ${clean(warning)}`,
    brief === null ? null : `\nWhat it was told:\n${clean(brief)}`,
    failed.length === 0 ? null : `\nWhat failed${where}:\n${failed.join("\n")}`,
    output ? `\nLast lines of the output:\n${lastLines(output, MOST_LINES)}` : null,
    `\nVersions: ${facts.versions}`,
  ];
  return parts.filter((part) => part !== null).join("\n");
}

/** The report about one step, as plain text, safe to paste anywhere. */
export const debugReport = (facts: ReportFacts): string =>
  safeText(facts.home, (clean) => write(facts, clean));
