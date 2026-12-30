// The written format of a drawing. Agents, templates and edits by hand all produce it.
import * as Schema from "effect/Schema";

/** The first line of every workflow file. A new, different format gets a new number. */
export const WORKFLOW_FORMAT = "combraton.workflow/1";

/** How many steps a drawing can have. The card of a chat, which the app puts in front, does not count. */
export const MOST_STEPS = 20;

/** The agents a step can ask for, by the short name that a workflow file uses. */
export const AgentId = Schema.Literals(["claude", "codex", "minimax", "gemini"]);
export type AgentId = typeof AgentId.Type;

/** One button under a question, and whether the work goes on after it. */
export const Answer = Schema.Struct({
  say: Schema.String,
  then: Schema.Literals(["continue", "end"]),
});
export type Answer = typeof Answer.Type;

/**
 * Whether choosing `chosen` gives the run up: it ends the work where another answer goes on. Where
 * none goes on, as a last question may be drawn, each answer is a plain decision.
 */
export const givesUp = (answers: readonly Answer[], chosen: Answer | undefined): boolean =>
  chosen?.then === "end" && answers.some(({ then }) => then === "continue");

const everyStep = {
  id: Schema.String,
  name: Schema.String,
  after: Schema.Array(Schema.String),
};

const agentWork = {
  agent: AgentId,
  model: Schema.optionalKey(Schema.String),
  /** How hard the agent thinks, in the words of its provider, such as "high". Only when chosen. */
  effort: Schema.optionalKey(Schema.String),
  brief: Schema.String,
  gives: Schema.String,
};

/** A step in which an agent works. Without `model`, the agent uses the person's usual one. */
export const AgentStep = Schema.Struct({
  kind: Schema.Literal("agent"),
  ...everyStep,
  ...agentWork,
  files: Schema.Literals(["reads", "changes"]),
});
export type AgentStep = typeof AgentStep.Type;

/** A step in which a second agent judges earlier work. It never changes files and is not proof. */
export const ReviewStep = Schema.Struct({
  kind: Schema.Literal("review"),
  ...everyStep,
  ...agentWork,
  files: Schema.Literal("reads"),
});
export type ReviewStep = typeof ReviewStep.Type;

/** A step that runs a command. Only this kind can prove something. */
export const CheckStep = Schema.Struct({
  kind: Schema.Literal("check"),
  ...everyStep,
  command: Schema.String,
});
export type CheckStep = typeof CheckStep.Type;

/** A step that stops and asks the person. */
export const QuestionStep = Schema.Struct({
  kind: Schema.Literal("question"),
  ...everyStep,
  question: Schema.String,
  answers: Schema.Array(Answer),
});
export type QuestionStep = typeof QuestionStep.Type;

/** One card of a drawing. `kind` says which of the four it is. */
export const Step = Schema.Union([AgentStep, ReviewStep, CheckStep, QuestionStep]);
export type Step = typeof Step.Type;

/**
 * An arrow back to an earlier step. The work can go back `max` times, so 2 means at most 3 rounds.
 * A "Redo" by the person does not count.
 */
export const Loop = Schema.Struct({
  from: Schema.String,
  backTo: Schema.String,
  max: Schema.Finite,
});
export type Loop = typeof Loop.Type;

/** A part the person fills in before a run. Texts name it as `{{id}}`. */
export const Blank = Schema.Struct({
  id: Schema.String,
  ask: Schema.String,
  example: Schema.String,
});
export type Blank = typeof Blank.Type;

/**
 * A whole drawing as it is written down. Decoding with this schema drops fields it does not know,
 * so read a file or an agent's answer with `checkWorkflow`, which refuses them.
 */
export const Workflow = Schema.Struct({
  format: Schema.Literal(WORKFLOW_FORMAT),
  name: Schema.String,
  summary: Schema.String,
  useWhen: Schema.String,
  blanks: Schema.Array(Blank),
  steps: Schema.Array(Step),
  loops: Schema.Array(Loop),
});
export type Workflow = typeof Workflow.Type;

/** A drawing saved for reuse. "project" means a file in the project's `.combraton/workflows/`. */
export const Template = Schema.Struct({
  templateId: Schema.String,
  from: Schema.Literals(["builtIn", "project", "yours"]),
  workflow: Workflow,
});
export type Template = typeof Template.Type;
