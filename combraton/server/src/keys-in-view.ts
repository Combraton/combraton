// The one place where keys and passwords are taken out of what a person reads of a run: its view and
// its log. Its events stay as they are, and so does what the next agent gets.
import { keyShapesHidden, keysHidden, type Workflow } from "@combraton/drawing";
import type {
  OpenRequest,
  Pause,
  RunLogEvent,
  RunView,
  ScheduleView,
  StepView,
} from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";

const stepWithoutKeys =
  ({ workflow, requests }: RunView) =>
  (step: StepView): StepView => {
    // Its line is what is asked or was chosen, so it has to say the same as the question.
    const isAsked =
      workflow.steps.some(({ id, kind }) => id === step.stepId && kind === "question") ||
      requests.some(({ kind, title }) => kind === "agentQuestion" && title === step.line);
    return {
      ...step,
      line: isAsked ? keyShapesHidden(step.line) : keysHidden(step.line),
      warning: step.warning === null ? null : keysHidden(step.warning),
      ...(step.notChecked && { notChecked: step.notChecked.map(keysHidden) }),
    };
  };

// Two answers that differ only in their keys would read the same, so each gets a number then.
function answersWithoutKeys<Answer extends { readonly say: string; readonly about?: string }>(
  answers: readonly Answer[],
): readonly Answer[] {
  const says = answers.map(({ say }) => keyShapesHidden(say));
  return answers.map((answer, at) => {
    const say = says[at] ?? "";
    const same = says.flatMap((other, place) => (other === say ? [place] : []));
    const isUnclear = say !== answer.say && same.length > 1;
    return {
      ...answer,
      say: isUnclear ? `${say} (${same.indexOf(at) + 1})` : say,
      ...(answer.about !== undefined && { about: keyShapesHidden(answer.about) }),
    };
  });
}

// The person says yes to the command of a permission, so they see all of it. An answer goes back by
// its place, so its words can change here.
function requestWithoutKeys(request: OpenRequest): OpenRequest {
  if (request.kind === "permission") return request;
  const title = keyShapesHidden(request.title);
  if (request.kind === "question") {
    return { ...request, title, answers: answersWithoutKeys(request.answers) };
  }
  const { answers } = request;
  return { ...request, title, ...(answers && { answers: answersWithoutKeys(answers) }) };
}

const pauseWithoutKeys = (pause: Pause): Pause => ({
  ...pause,
  text: keysHidden(pause.text),
  output: pause.output === null ? null : keysHidden(pause.output),
  ...(pause.sides && {
    sides: pause.sides.map(({ title, text }) => ({ title, text: keysHidden(text) })),
  }),
});

// Other parts of the drawing name a step by these, so they stay as they are.
const namesOfSteps = new Set(["id", "after", "from", "backTo"]);

const wordsWithoutKeys = (value: unknown, name = ""): unknown => {
  if (typeof value === "string") return namesOfSteps.has(name) ? value : keysHidden(value);
  if (Array.isArray(value)) return value.map((one) => wordsWithoutKeys(one, name));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [key, wordsWithoutKeys(one, key)]),
  );
};

/**
 * A drawing to make sentences of. They cut a long command, and half a key is not known as one any more,
 * so the keys have to be out before. Never what runs.
 */
export const drawingToTell = (workflow: Workflow): Workflow =>
  // Only words in it are other ones, so it is still a drawing.
  wordsWithoutKeys(workflow) as Workflow;

/** A schedule without keys: a command can stand in why it is paused, and in why nothing started. */
export const scheduleWithoutKeys = (schedule: ScheduleView): ScheduleView => ({
  ...schedule,
  paused: schedule.paused && { ...schedule.paused, text: keysHidden(schedule.paused.text) },
  lastTimes: schedule.lastTimes.map((time) => ({ ...time, text: keysHidden(time.text) })),
});

/** A run without the keys that agents, programs and providers wrote into its words. */
export const viewWithoutKeys = (view: RunView): RunView => ({
  ...view,
  now: keysHidden(view.now),
  steps: view.steps.map(stepWithoutKeys(view)),
  requests: view.requests.map(requestWithoutKeys),
  ...(view.answered && {
    answered: view.answered.map((one) => ({
      ...one,
      title: keyShapesHidden(one.title),
      answer: keyShapesHidden(one.answer),
    })),
  }),
  pause: view.pause && pauseWithoutKeys(view.pause),
});

// How the words that an event brings into the log lose their keys.
function hiderFor(from: RunEvent): (text: string) => string {
  switch (from.type) {
    // The person said yes or no to the command, so it stays whole.
    case "permissionAnswered":
    case "permissionTakenBack":
      return (text) => text;
    case "asked":
      return keyShapesHidden;
    case "answered":
      return from.answer.kind === "sendBack" ? keysHidden : keyShapesHidden;
    default:
      return keysHidden;
  }
}

/**
 * A line of the log without the keys in its words. `from` is the event that brought it. The commands
 * stay whole, because the person must see what ran. What a check printed lost its keys before its cut.
 */
export function logLineWithoutKeys(line: RunLogEvent, from: RunEvent): RunLogEvent {
  const hide = hiderFor(from);
  switch (line.type) {
    case "asked":
    case "answered":
    case "note":
    case "paused":
      return { ...line, text: hide(line.text) };
    case "continued":
      return { ...line, note: hide(line.note) };
    case "undone":
      return { ...line, files: line.files.map(hide) };
    case "check":
      return { ...line, ...(line.line !== undefined && { line: hide(line.line) }) };
    // Its reasons come without keys, because the chat of the step shows them too.
    case "round":
    case "allowedByItself":
    case "ended":
      return line;
  }
}
