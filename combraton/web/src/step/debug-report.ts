// The text a person copies to ask someone for help. It goes out of the app, so `cleanerOf` hides
// what may open a door or name the person, and the person reads it before it goes.
import { cleanerOf } from "@combraton/drawing";
import type { StepDetails } from "@combraton/drawing/views";

import type { ChatProblem } from "../host.ts";
import { lastLines } from "./output.ts";
import { problemSentence } from "./problem-sentence.ts";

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

// Every text is cleaned whole, before a part of it is cut off, which could leave half a key.
function cleaned(facts: ReportFacts): ReportFacts {
  const { goal, step, line, warning, brief, command, problems, home } = facts;
  const told = problems.flatMap((one) => [one.subject, one.output]);
  const texts = [goal, step, line, warning, brief, command?.command, command?.output, ...told];
  const clean = cleanerOf(
    texts.filter((text) => typeof text === "string"),
    home,
  );
  const maybe = (text: string | null) => (text === null ? null : clean(text));
  return {
    ...facts,
    goal: clean(goal),
    step: clean(step),
    line: clean(line),
    warning: maybe(warning),
    brief: maybe(brief),
    command: command && {
      ...command,
      command: clean(command.command),
      output: clean(command.output),
    },
    problems: problems.map((one) => ({
      ...one,
      subject: clean(one.subject),
      output: maybe(one.output),
    })),
  };
}

function failures({ command, problems }: ReportFacts): readonly string[] {
  const told = problems.slice(-MOST_PROBLEMS).map((one) => `- ${problemSentence(one)}`);
  if (command === null) return told;
  const code = command.exitCode === null ? "did not run to its end" : `exit ${command.exitCode}`;
  return [...told, `- Command: ${command.command} (${code})`];
}

/** The report about one step, as plain text, safe to paste anywhere. */
export function debugReport(raw: ReportFacts): string {
  const facts = cleaned(raw);
  const { goal, step, who, round, state, line, warning, brief, command, problems } = facts;
  const failed = failures(facts);
  const where = facts.whole ? "" : ", in the part of the chat that was loaded";
  const output = command?.output ?? problems.findLast((one) => one.output)?.output ?? null;
  const parts = [
    `Goal: ${goal}`,
    `Step: ${step} (${who}), round ${round}`,
    `State: ${state}. ${line}`.trimEnd(),
    warning === null ? null : `Warning: ${warning}`,
    brief === null ? null : `\nWhat it was told:\n${brief}`,
    failed.length === 0 ? null : `\nWhat failed${where}:\n${failed.join("\n")}`,
    output ? `\nLast lines of the output:\n${lastLines(output, MOST_LINES)}` : null,
    `\nVersions: ${facts.versions}`,
  ];
  return parts.filter((part) => part !== null).join("\n");
}
