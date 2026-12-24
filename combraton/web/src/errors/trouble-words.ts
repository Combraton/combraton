// oxlint-disable effecttsgo/global-date -- Screen code with no Effect runtime.
// What the person can do about each reason a run stands still, in words.
import type { Step } from "@combraton/drawing";
import type { Pause, Trouble } from "@combraton/drawing/views";

/** What is known about a paused run beyond the server's own sentence. */
export interface TroubleFacts {
  /** The name of the agent of the step, or `null` when it is no agent's. */
  readonly agent: string | null;
  /** When a usage limit ends, if the agent said so. */
  readonly resetsAt: string | null;
  readonly now: number;
}

/** Whether a check's command never started, so that nothing was checked. */
export const couldNotStart = ({ why, output }: Pause): boolean =>
  why === "checkFailed" && (output?.startsWith("The command could not run.") ?? false);

function resetSentence({ resetsAt, now }: TroubleFacts): string {
  const at = resetsAt === null ? Number.NaN : Date.parse(resetsAt);
  if (Number.isNaN(at)) return "Press Continue when the limit is reset.";
  if (at <= now) return "The limit has been reset. Press Continue.";
  const time = new Date(at);
  const clock = time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = time.toDateString() === new Date(now).toDateString();
  const day = time.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `The limit is reset at ${clock}${today ? "" : ` on ${day}`}. Press Continue then.`;
}

const sentences: Readonly<Partial<Record<Trouble, string>>> = {
  youStopped: "Continue goes on where it stopped.",
  crashed: "It was started again once by itself and broke off again. Continue tries once more.",
  restarted: "Continue goes on where the agent was.",
  agentFailed: "Open the step to see what went wrong. Continue tries again.",
  noResult: "Redo it with a note that says what you want back.",
  folderMissing: "Nothing can go on without it. End the run and start the work again.",
  prepareFailed: "Read what it printed. If the command is wrong, change it. If not, try again.",
};

/** The one thing to do next, under the server's sentence. `null` for a check that did not pass. */
export function nextSentence(pause: Pause, facts: TroubleFacts): string | null {
  if (couldNotStart(pause)) {
    return "The command did not start, so nothing was checked. Make it work on this computer, then run the check again.";
  }
  if (pause.why === "signedOut") {
    return `Sign in to ${facts.agent ?? "the agent"} in the settings, then press Continue.`;
  }
  return pause.why === "limitReached" ? resetSentence(facts) : (sentences[pause.why] ?? null);
}

/** What another try of this step does to the files. It is said before the click. */
export function redoSentence(step: Step | undefined): string | null {
  if (step?.kind === "agent" && step.files === "changes") {
    return "The files go back to how they were before this step. What you changed in the run's folder since then goes too.";
  }
  if (step?.kind === "agent") return "It only reads, so it runs again on the files as they are.";
  if (step?.kind !== "check" && step?.kind !== "review") return null;
  return `With a note, the agent before this ${step.kind} works on the files first. Without one, the ${step.kind} runs again on the files as they are.`;
}
