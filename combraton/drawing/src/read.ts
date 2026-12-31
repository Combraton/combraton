// Turns an unknown input into a Workflow. What is missing becomes empty, so that a rule can name it
// and the person still sees the drawing. What cannot be written as a drawing is named here.
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

import type { RuleId } from "./check.ts";
import { quoted } from "./words.ts";
import {
  AgentStep,
  CheckStep,
  MOST_STEPS,
  QuestionStep,
  ReviewStep,
  type Step,
  Workflow,
  WORKFLOW_FORMAT,
} from "./workflow.ts";

/** Why an input is no drawing, with the rule it breaks and the step it is about. */
export interface Unreadable {
  readonly rule: RuleId;
  readonly stepId: string | null;
  readonly text: string;
}

type Fields = Readonly<Record<string, unknown>>;
type Path = readonly PropertyKey[];

// Far above `MOST_STEPS`. With more than this, nobody could even look at a drawing. The same goes for
// its blanks and loops, for the arrows and answers of a step, and for what is wrong with it.
const MOST_TO_SHOW = 100;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

const asWritten = { errors: "all", onExcessProperty: "error" } as const;
const allIssues = SchemaIssue.makeFormatterStandardSchemaV1();

// Where the input differs from the format: the path of every field that is wrong or unknown.
const wrongPlaces = (error: Schema.SchemaError): readonly Path[] =>
  allIssues(error.issue).issues.map(({ path = [] }) =>
    path.map((part) => (typeof part === "object" ? part.key : part)),
  );

// How a step of one kind is read, its fields, and what stands in a field that is missing.
interface Kind {
  readonly read: (input: unknown) => Result.Result<Step, Schema.SchemaError>;
  readonly fields: object;
  readonly empty: Fields;
}
const kinds: Readonly<Record<Step["kind"], Kind>> = {
  agent: {
    read: Schema.decodeUnknownResult(AgentStep, asWritten),
    fields: AgentStep.fields,
    empty: { id: "", name: "", brief: "", gives: "" },
  },
  review: {
    read: Schema.decodeUnknownResult(ReviewStep, asWritten),
    fields: ReviewStep.fields,
    empty: { id: "", name: "", brief: "", gives: "", files: "reads" },
  },
  check: {
    read: Schema.decodeUnknownResult(CheckStep, asWritten),
    fields: CheckStep.fields,
    empty: { id: "", name: "", command: "" },
  },
  question: {
    read: Schema.decodeUnknownResult(QuestionStep, asWritten),
    fields: QuestionStep.fields,
    empty: { id: "", name: "", question: "", answers: [] },
  },
};
const isKind = (kind: unknown): kind is Step["kind"] =>
  typeof kind === "string" && Object.hasOwn(kinds, kind);

const withEmpty = (empty: Fields, input: Fields): Fields => ({
  ...empty,
  ...Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== null && value !== undefined),
  ),
});

// What to say about one wrong place in a step. `name` is how the sentence calls the step.
function aboutStep(name: string, kind: Step["kind"], path: Path): readonly [RuleId, string] {
  const field = String(path[0]);
  const last = String(path.at(-1));
  const inAnswer = path.length > 2 && last !== "say" && last !== "then";
  if (inAnswer || !Object.hasOwn(kinds[kind].fields, field)) {
    return [0, `${name} has a field ${quoted(last)} that does not belong there.`];
  }
  switch (field) {
    case "agent":
      return [1, `${name} does not name an agent that we know.`];
    case "files":
      return kind === "review"
        ? [1, `${name} is a review, so it may only read files.`]
        : [1, `${name} does not say if it only reads files or changes them.`];
    case "after":
      return [1, `${name} does not say which steps it comes after.`];
    case "answers":
      return [10, `${name} has an answer that does not say if the work continues or ends.`];
    default:
      return [1, `${name} has a “${field}” that is not a text.`];
  }
}

function tellTooMany(who: string, what: string, list: unknown, rule: RuleId): Unreadable | null {
  if (!isList(list) || list.length <= MOST_TO_SHOW) return null;
  const text = `${who} has ${list.length} ${what}. At most ${MOST_TO_SHOW} can be read.`;
  return { rule, stepId: null, text };
}

interface ReadStep {
  readonly step: Step | null;
  readonly problems: readonly Unreadable[];
}

function readStep(input: unknown, index: number): ReadStep {
  // Nothing of this is drawn, so there is no other place to count than the list itself.
  const place = `Step ${index + 1} of the list`;
  if (!isFields(input)) {
    const text = `${place} is not written as a step.`;
    return { step: null, problems: [{ rule: 1, stepId: null, text }] };
  }
  const stepId = textOf(input["id"]) || null;
  const name = textOf(input["name"]).trim() === "" ? place : quoted(textOf(input["name"]));
  const kind = input["kind"];
  if (!isKind(kind)) {
    const text = `${name} is not an agent, a review, a check or a question.`;
    return { step: null, problems: [{ rule: 1, stepId, text }] };
  }
  const tooMany =
    tellTooMany(name, "arrows", input["after"], 3) ??
    tellTooMany(name, "answers", input["answers"], 10);
  if (tooMany) return { step: null, problems: [{ ...tooMany, stepId }] };
  const read = kinds[kind].read(withEmpty(kinds[kind].empty, input));
  if (Result.isSuccess(read)) return { step: read.success, problems: [] };
  const said = new Map<string, RuleId>();
  for (const path of wrongPlaces(read.failure)) {
    const [rule, text] = aboutStep(name, kind, path);
    said.set(text, rule);
  }
  const problems = [...said].slice(0, MOST_TO_SHOW);
  return { step: null, problems: problems.map(([text, rule]) => ({ rule, stepId, text })) };
}

const readTop = Schema.decodeUnknownResult(Workflow, asWritten);
const topFields = new Set([
  ...Object.keys(Workflow.fields),
  "id",
  "ask",
  "example",
  "from",
  "backTo",
  "max",
]);

/** A drawing, or `null` with all the reasons why the input is none. */
export interface ReadWorkflow {
  readonly workflow: Workflow | null;
  readonly problems: readonly Unreadable[];
}

// Everything of a drawing but its steps.
function readFrame(input: Fields): ReadWorkflow {
  const tooMany =
    tellTooMany("The drawing", "blanks", input["blanks"], 0) ??
    tellTooMany("The drawing", "loops", input["loops"], 0);
  if (tooMany) return { workflow: null, problems: [tooMany] };
  const entries = (list: unknown, empty: Fields) =>
    isList(list) ? list.map((entry) => (isFields(entry) ? withEmpty(empty, entry) : entry)) : list;
  const loops = entries(input["loops"] ?? [], { from: "", backTo: "", max: 0 });
  const read = readTop({
    ...withEmpty({ name: "", summary: "", useWhen: "" }, input),
    blanks: entries(input["blanks"] ?? [], { id: "", ask: "", example: "" }),
    // A limit that is no number is no limit. Rule 7 says so.
    loops: isList(loops)
      ? loops.map((loop) =>
          isFields(loop) && !Number.isFinite(loop["max"]) ? { ...loop, max: 0 } : loop,
        )
      : loops,
    steps: [],
  });
  if (Result.isSuccess(read)) return { workflow: read.success, problems: [] };
  const said = wrongPlaces(read.failure).map((path) => {
    const last = path.findLast((part) => typeof part === "string") ?? "";
    return topFields.has(last)
      ? `The “${String(path[0])}” of the drawing is not written the right way.`
      : `The drawing has a field ${quoted(last)} that does not belong there.`;
  });
  const different = [...new Set(said)].slice(0, MOST_TO_SHOW);
  const problems = different.map((text) => ({ rule: 0, stepId: null, text }) as const);
  return { workflow: null, problems };
}

const notADrawing = (text: string, rule: RuleId = 0): ReadWorkflow => ({
  workflow: null,
  problems: [{ rule, stepId: null, text }],
});

function readFields(input: unknown): ReadWorkflow {
  if (!isFields(input)) return notADrawing("This is not a drawing.");
  if (input["format"] !== WORKFLOW_FORMAT) {
    return notADrawing(`This is not a drawing: it does not say "format": "${WORKFLOW_FORMAT}".`);
  }
  const list = input["steps"];
  if (!isList(list)) return notADrawing("This drawing has no list of steps.");
  if (list.length > MOST_TO_SHOW) {
    const text = `There are ${list.length} steps. A drawing has at most ${MOST_STEPS}.`;
    return notADrawing(text, 12);
  }
  const frame = readFrame(input);
  const read = list.map(readStep);
  const problems = [...frame.problems, ...read.flatMap((step) => step.problems)];
  if (frame.workflow === null || problems.length > 0) return { workflow: null, problems };
  return {
    workflow: { ...frame.workflow, steps: read.flatMap(({ step }) => step ?? []) },
    problems,
  };
}

/** Reads what an agent, a file or an edit gives us. It never throws, whatever the input is. */
export function readWorkflow(input: unknown): ReadWorkflow {
  try {
    return readFields(input);
  } catch {
    // No JSON does this, only an object of a program: a field that throws when it is read.
    return notADrawing("This is not a drawing: it cannot be read to its end.");
  }
}
