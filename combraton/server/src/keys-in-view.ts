// The one place where keys and passwords are taken out of what a person reads of a run. Its events
// stay as they are, and so does what the next agent gets.
import { keysHidden } from "@combraton/drawing";
import type { OpenRequest, Pause, RunView, StepView } from "@combraton/drawing/views";

const stepWithoutKeys = (step: StepView): StepView => ({
  ...step,
  line: keysHidden(step.line),
  warning: step.warning === null ? null : keysHidden(step.warning),
  ...(step.notChecked && { notChecked: step.notChecked.map(keysHidden) }),
});

// The person says yes to the command of a permission, so they see all of it. A question of the drawing
// is their own. The answer to an agent goes back by its place, so its words can change here.
function requestWithoutKeys(request: OpenRequest): OpenRequest {
  if (request.kind !== "agentQuestion") return request;
  const { title, answers } = request;
  const offered = answers?.map(({ say, about }) => ({
    say: keysHidden(say),
    ...(about !== undefined && { about: keysHidden(about) }),
  }));
  return { ...request, title: keysHidden(title), ...(offered && { answers: offered }) };
}

const pauseWithoutKeys = (pause: Pause): Pause => ({
  ...pause,
  text: keysHidden(pause.text),
  output: pause.output === null ? null : keysHidden(pause.output),
  ...(pause.sides && {
    sides: pause.sides.map(({ title, text }) => ({ title, text: keysHidden(text) })),
  }),
});

/** A run without the keys that agents, programs and providers wrote into its words. */
export const viewWithoutKeys = (view: RunView): RunView => ({
  ...view,
  now: keysHidden(view.now),
  steps: view.steps.map(stepWithoutKeys),
  requests: view.requests.map(requestWithoutKeys),
  ...(view.answered && {
    answered: view.answered.map((one) => ({
      ...one,
      title: keysHidden(one.title),
      answer: keysHidden(one.answer),
    })),
  }),
  pause: view.pause && pauseWithoutKeys(view.pause),
});
