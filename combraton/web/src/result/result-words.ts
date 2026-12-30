// The sentences on the result of a run that the app says itself: only what it knows.
import {
  agentNames,
  asSentence,
  keysHidden,
  listed,
  noFileChanged,
  showSentence,
  type Step,
  stepsAfter,
  type Workflow,
} from "@combraton/drawing";
import type {
  RunAnswer,
  RunResult,
  RunView,
  StepView,
  ToldFileView,
} from "@combraton/drawing/views";

/** A text of an agent or a program as this page shows it. No key is in it. */
export const shown = (text: string): string => showSentence(keysHidden(text));

/** The whole answer as it can be copied, without any key that stood in it. */
export const wholeAnswer = ({ said, line }: RunAnswer): string => keysHidden(said ?? line);

/** The step at which a run ended without success, by the rule of the server. */
export function failedStep({ state, workflow, steps }: RunView): Step | undefined {
  if (state !== "ended") return undefined;
  const failed = steps.findLast((one) => {
    const after = stepsAfter(workflow, one.stepId);
    return (
      one.state === "failed" && steps.every(({ stepId, round }) => !after.has(stepId) || !round)
    );
  });
  return workflow.steps.find(({ id }) => id === failed?.stepId);
}

const youEnded = "You ended this run.";

/** How an ended run stands. A step that failed is told too: it is why the run went no further. */
export function endedNow(run: RunView): string {
  const now = asSentence(shown(run.now));
  const step = failedStep(run);
  if (step === undefined) return now;
  const name = `“${shown(step.name)}”`;
  return now.startsWith(youEnded)
    ? `${name} failed, and you ended the run.${now.slice(youEnded.length)}`
    : `${name} failed. ${now}`;
}

/** What stands over the result of a run that was ended: what is under it is no answer to all of it. */
export function endedWords(run: RunView): string | null {
  const { state, workflow, steps } = run;
  if (state !== "ended") return null;
  const isWhole = workflow.steps.every(({ id }) =>
    steps.some((step) => step.stepId === id && step.state === "done"),
  );
  const ended = endedNow(run);
  if (failedStep(run)) return `${ended} What stands here is from before that.`;
  return isWhole
    ? ended
    : `${ended} It did not get to its end, and what stands here is from before that.`;
}

/** The step whose agent worked last and has a chat, for a result that has no words of an agent. */
export function lastChatOf({
  steps,
  workflow,
}: RunView): { readonly stepId: string; readonly name: string } | null {
  const at = ({ endedAt, startedAt }: StepView) => endedAt ?? startedAt ?? "";
  const last = steps
    .filter(({ chatId }) => chatId !== null)
    .toSorted((one, other) => at(other).localeCompare(at(one)))[0];
  const step = workflow.steps.find(({ id }) => id === last?.stepId);
  return step ? { stepId: step.id, name: step.name } : null;
}

/** Who told of the files outside of the project, and how far the app looked at them. */
export function toldSource({ steps }: Workflow, files: readonly ToldFileView[]): string {
  const agents = files.flatMap((file) => {
    const step = steps.find(({ id }) => id === file.stepId);
    return step && "agent" in step ? [agentNames[step.agent]] : [];
  });
  const who = agents.length === 0 ? "An agent" : listed([...new Set(agents)]);
  const [them, they] = files.length === 1 ? ["it", "it is"] : ["them", "they are"];
  const seen = files.filter(({ state }) => state !== "notLooked").length;
  const looked =
    seen === 0
      ? `The app did not look at ${them}.`
      : `The app only looked whether ${seen < files.length ? "some of them are" : they} there.`;
  return `${who} told us about ${them}. ${looked}`;
}

const sawOf = ({ state, kind, changedSinceStart }: ToldFileView): string => {
  if (state === "gone") return "It is not there now.";
  if (state === "notLooked") return "The app did not look whether it is there.";
  if (kind === "link") return "It is a link to another place.";
  return changedSinceStart === false ? "It is older than this run." : "";
};

/** What stands under a file outside: what it is in the words of the agent, and what the app saw. */
export function toldAbout(file: ToldFileView): string {
  const what = shown(file.what).trim();
  const saw = sawOf(file);
  if (what === "") return saw;
  return saw === "" ? what : `${asSentence(what)} ${saw}`;
}

/** For a run without a changed file, which can still have given something. */
export function nothingToMerge({ answer, files }: Pick<RunResult, "answer" | "files">): string {
  const no = `${noFileChanged.replace(/\.$/, "")}, so there is nothing to merge.`;
  const told = files.length === 1 ? "the file" : `the ${files.length} files`;
  const gave = [
    ...(answer === null ? [] : ["the answer"]),
    ...(files.length === 0 ? [] : [`${told} that it told of`]),
  ];
  return gave.length === 0 ? no : `${no} What this run gave you is ${listed(gave)}.`;
}
