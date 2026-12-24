import type { AgentStep, ReviewStep, Step } from "@combraton/drawing";

import type { Finished, Reason, RunHistory } from "./history.ts";
import { onlyReads } from "./next-move.ts";
import type { RunInput } from "./runs.ts";

/** Longer answers of earlier steps are cut, so that the agent's own task stays in sight. */
const MOST_OF_AN_ANSWER = 4000;

const cut = (text: string) =>
  text.length <= MOST_OF_AN_ANSWER ? text : `${text.slice(0, MOST_OF_AN_ANSWER)}\n[cut here]`;

const resultOf = (step: Step, finished: Finished): string => {
  switch (finished.kind) {
    case "reused":
      return [finished.result, finished.said].filter((text) => text !== "").join("\n");
    case "check": {
      const how = finished.exitCode === 0 ? "passed" : "did not pass";
      return `The command "${finished.command}" ${how}.\n${finished.output}`.trim();
    }
    case "question": {
      const { answer } = finished;
      const said =
        step.kind === "question" && answer.kind === "choose"
          ? step.answers[answer.index]?.say
          : undefined;
      const question = step.kind === "question" ? step.question : step.name;
      return `The person was asked: ${question}\nThe answer: ${said ?? "none"}`;
    }
    case "agent": {
      const { result, said, mustChange } = finished.end;
      const change = mustChange === null ? "" : `Wants changed: ${mustChange}`;
      return [result, said === result ? "" : said, change].filter((text) => text !== "").join("\n");
    }
  }
};

const earlierResults = (steps: readonly Step[], step: Step, history: RunHistory) => {
  const before = new Set(step.after);
  // From the end, so that a step's own arrows are known before the steps they come from.
  for (let size = 0; size !== before.size;) {
    size = before.size;
    for (const { id, after } of steps) if (before.has(id)) for (const one of after) before.add(one);
  }
  const texts = steps
    .filter(({ id }) => before.has(id))
    .flatMap((earlier) => {
      const finished = history.steps.get(earlier.id)?.finished;
      return finished == null
        ? []
        : [`## ${earlier.name}\n${cut(resultOf(earlier, finished)).trim()}`];
    });
  return texts.length === 0 ? "" : ["# What the steps before you did", ...texts].join("\n\n");
};

const withNote = (sentence: string, note: string) =>
  note === "" ? sentence : `${sentence}\n\nThe person says: ${note}`;

const whyAgain = (reason: Reason): string => {
  switch (reason.how) {
    case "first":
      return "";
    case "again":
      return "The work before you was done again. Do your step again on the files as they are now.";
    case "sentBack":
      return `Your work was sent back. The files are as you left them. Change this:\n\n${reason.notes.join("\n\n")}`;
    case "goOn":
      return withNote(
        "You were stopped halfway. The files are as you left them. Look what is done already, and do the rest.",
        reason.note,
      );
    case "redo":
      return withNote(
        "This step was done before, and the person wants it done again. The files are back to how they were before it.",
        reason.note,
      );
  }
};

const notesText = `# Notes for the next agent
Write notes for the next agent on this project. It will not see this conversation.
Go through the goal, the task and what the person says, one sentence at a time. Write one note for each:
- choice, rule or limit the person stated, even in passing ("decision")
- idea the person said no to ("rejected")
- surprising fact you found that the code alone does not make obvious ("finding")
Skip small talk, and skip what anyone can see by opening the file. Forgetting something the person decided is the worst mistake.
Say in "by" who it comes from, the person or you, and in "files" the files it is about.`;

const handBack = (step: AgentStep | ReviewStep) => {
  const texts = [
    `# What to hand back`,
    `Hand on: ${step.gives}`,
    `"result" is the one line on your card: what came out, in at most 12 plain words.`,
  ];
  if (step.kind === "review") {
    texts.push(
      `You judge the work of others. "verdict" is "approved" when it is good as it is, and "sendBack" when something must change. Then say in "mustChange" what, so clearly that another agent can do it.`,
    );
  }
  return texts.join("\n");
};

/** What one agent is told: word for word this text, also when it goes on in an earlier chat. */
export function writeBrief(about: {
  readonly input: RunInput;
  readonly step: AgentStep | ReviewStep;
  readonly history: RunHistory;
  /** From memory. Empty when there is nothing to tell. */
  readonly memory: string;
}): string {
  const { input, step, history, memory } = about;
  const { note } = input;
  return [
    `You do one step of a larger piece of work. Other agents do the other steps, so do only yours.`,
    `# The goal of the whole work\n${input.goal}`,
    memory,
    earlierResults(input.workflow.steps, step, history),
    `# Your step: ${step.name}\n${step.brief}`,
    note?.stepIds.includes(step.id) ? `The person says: ${note.text}` : "",
    whyAgain(history.steps.get(step.id)?.reason ?? { how: "first" }),
    onlyReads(step)
      ? "You only read. Do not change, make or remove any file in this folder. Changes are undone."
      : "Work only in this folder. Leave your changes in the files and do not commit them.",
    notesText,
    handBack(step),
  ]
    .filter((text) => text !== "")
    .join("\n\n");
}
