// The text a person copies to ask someone for help. It goes out of the app, so nothing in it may
// open a door: no keys, no passwords and no paths that name the person.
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
  readonly versions: string;
}

const hidden = "[hidden]";

// Keys that show what they are by how they begin, and private key blocks.
const keys = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:sk|rk|pk)[-_](?:live|test|proj|ant)?[-_]?[\w-]{16,}/g,
  /\b(?:gh[pousr]_|github_pat_|glpat-|npm_|xox[abprs]-)[\w-]{16,}/g,
  /\b(?:AKIA[0-9A-Z]{16}|AIza[\w-]{30,})/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g,
  /\b\d{8,10}:[\w-]{35}\b/g,
];

// A value that stands after a word which says that it is secret.
const named =
  /([\w-]*(?:api[_-]?key|secret|token|password|passwd|private[_-]?key)[\w-]*["']?\s*[:=]\s*["']?)[^\s"',;]{4,}/gi;
const bearer = /\b(bearer|basic)(\s+)[\w.~+/=-]{12,}/gi;
const inAddress = /(\b[a-z][\w+.-]*:\/\/)[^/\s:@]*:[^/\s@]+@/gi;

// The home folder of a person, on macOS, Linux and Windows.
const home = /(?:\/Users|\/home)\/[^/\s"':]+|\/root(?=\/)|\b[A-Za-z]:\\Users\\[^\\\s"':]+/g;

/** A text without keys, passwords and the paths of a home folder. */
export function withoutSecrets(text: string): string {
  const unkeyed = keys.reduce((left, key) => left.replace(key, hidden), text);
  return unkeyed
    .replace(inAddress, `$1${hidden}@`)
    .replace(bearer, `$1$2${hidden}`)
    .replace(named, `$1${hidden}`)
    .replace(home, "~");
}

/** How many problems and lines a report takes: enough to see the failure, short enough to send. */
const MOST_PROBLEMS = 5;
const MOST_LINES = 40;

function failures({ command, problems }: ReportFacts): readonly string[] {
  const told = problems.slice(-MOST_PROBLEMS).map((one) => `- ${problemSentence(one)}`);
  if (command === null) return told;
  const code = command.exitCode === null ? "did not run to its end" : `exit ${command.exitCode}`;
  return [...told, `- Command: ${command.command} (${code})`];
}

/** The report about one step, as plain text, safe to paste anywhere. */
export function debugReport(facts: ReportFacts): string {
  const { goal, step, who, round, state, line, warning, brief, command, problems } = facts;
  const failed = failures(facts);
  const output = command?.output ?? problems.findLast((one) => one.output)?.output ?? null;
  const parts = [
    `Goal: ${goal}`,
    `Step: ${step} (${who}), round ${round}`,
    `State: ${state}. ${line}`.trimEnd(),
    warning === null ? null : `Warning: ${warning}`,
    brief === null ? null : `\nWhat it was told:\n${brief}`,
    failed.length === 0 ? null : `\nWhat failed:\n${failed.join("\n")}`,
    output ? `\nLast lines of the output:\n${lastLines(output, MOST_LINES)}` : null,
    `\nVersions: ${facts.versions}`,
  ];
  return withoutSecrets(parts.filter((part) => part !== null).join("\n"));
}
