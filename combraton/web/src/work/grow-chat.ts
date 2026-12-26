// What a normal chat grows into: a drawing whose first card is the chat.
import type { AgentId, Workflow } from "@combraton/drawing";

import { type Added, addWith, type WithStep } from "../edit/canvas-edits.ts";
import { changeStep } from "../edit/step-edits.ts";
import { chatStepId, type PlainChat } from "./plain-chat.ts";

// A title or a note can hold what a template writes for a question. Nobody would answer it here.
const noBlanks = (text: string) => text.replaceAll("{{", "{ {").replaceAll("}}", "} }");

/** The drawing with the chat as its one step, as the server keeps it. */
export function drawingOfChat({ title, agent }: Pick<PlainChat, "title" | "agent">): Workflow {
  const name = noBlanks(title);
  return {
    format: "combraton.workflow/1",
    name,
    summary: "It begins with a chat, and the steps after it go on from there.",
    useWhen: "",
    blanks: [],
    steps: [
      {
        kind: "agent",
        id: chatStepId,
        name,
        after: [],
        // No chat with an unknown agent grows.
        agent: agent === "unknown" ? "claude" : agent,
        // The chat is done, so only a review that sends it back lets an agent read this.
        brief: "Do what the goal asks for.",
        gives: "its result",
        files: "changes",
      },
    ],
    loops: [],
  };
}

// Another line tells the agent to leave changes alone that were there before it. These it may touch.
const earlierWay =
  "An earlier way is in the files already: the changes that the chat before this step made and nobody committed. You may replace them wherever the note above asks for something else.";

// Only a review can be refused, and only where no agent changes files. Here the chosen one does.
function add(workflow: Workflow, kind: Added, after: string, agents: readonly AgentId[]): WithStep {
  const made = addWith(workflow, kind, after, agents);
  if ("refused" in made) throw new Error(made.refused);
  return made;
}

/**
 * The drawing with one more agent that does it in another way, as the person's note says, and a
 * review of that: a drawing runs only when each change is checked. `agents` are those that are ready.
 */
export function anotherWay(chat: PlainChat, note: string, agents: readonly AgentId[]): WithStep {
  const { workflow, stepId } = add(drawingOfChat(chat), "agent", chatStepId, agents);
  // A name of its own, so that it is told from the chat and its review in a list.
  const name = `Another way: ${workflow.name}`;
  const brief = `${noBlanks(note.trim())}\n\n${earlierWay}`;
  const told = changeStep(workflow, stepId, (step) =>
    step.kind === "agent"
      ? { ...step, name: "Try another way", brief, gives: "the other way" }
      : step,
  );
  return { workflow: { ...add(told, "review", stepId, agents).workflow, name }, stepId };
}

/** Whether the first step can be added to a chat now. With a drawing already, that one grows. */
export const canGrow = (chat: PlainChat): boolean =>
  chat.begun === null && whyNotGrow(chat) === null;

/** Why no step can be added to a chat now, as a sentence for the person, or `null` when one can. */
export function whyNotGrow(chat: PlainChat): string | null {
  const { agent, state, answered, inProject, ownFolder } = chat;
  if (!inProject) return "It belongs to no project, so add steps to a chat in one.";
  if (agent === "unknown") return "No drawing can use this agent yet.";
  if (ownFolder) {
    return "Its files are in a folder of their own, so bring them into the project and add steps to a chat there.";
  }
  if (state === "working") return "You can add steps when it has finished.";
  if (state === "needsYou") return "You can add steps when it has your answer and is done.";
  if (state === "failed" || state === "stopped") {
    return "Write to it in the chat. You can add steps when it is done.";
  }
  return answered ? null : "You can add steps when the agent has answered here.";
}
