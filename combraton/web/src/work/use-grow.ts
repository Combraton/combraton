import type { AgentId } from "@combraton/drawing";
import { useRef } from "react";

import { useCalls } from "../calls.ts";
import { keepPlaces } from "../drawing/moved-storage.ts";
import { nowhere, type Place } from "../drawing/moved.ts";
import { addAgent, addWith, type WithStep } from "../edit/canvas-edits.ts";
import { tellAdded } from "../edit/just-added.ts";
import type { CanvasEdits } from "../edit/use-canvas-edits.ts";
import { useHost } from "../host.ts";
import { useSend } from "../use-send.ts";
import { drawingOfChat } from "./grow-chat.ts";
import { chatStepId, type PlainChat } from "./plain-chat.ts";

/** Makes a piece of work out of a normal chat and opens it with the panel of its new step. */
export function useGrow() {
  const { createWork } = useCalls();
  const { openWork } = useHost();
  const { send, problem, off } = useSend();
  // A key can come again before the page has changed, and that would make a second piece of work.
  const isSent = useRef(false);
  const grow = async (
    { projectId, chatId }: PlainChat,
    { workflow, stepId }: WithStep,
    place?: Place,
  ) => {
    if (isSent.current) return;
    isSent.current = true;
    const isMade = await send(async () => {
      // No goal is given: the server takes what the person asked in the chat.
      const from = { kind: "workflow", workflow } as const;
      const { workId } = await createWork({ projectId, goal: "", from, chatId });
      if (place) keepPlaces(workId, { before: nowhere, after: new Map([[stepId, place]]) });
      tellAdded(workId, stepId);
      openWork(workId, { stepId });
    });
    isSent.current = isMade;
  };
  return { grow, problem, off };
}

/**
 * What can be done right on the drawing of a normal chat. Its one card is the chat, which stays as it
 * is, so the first step that is added makes a new drawing.
 */
export function growingEdits({
  chat,
  agents,
  grow,
  onMessage,
}: Pick<CanvasEdits, "onMessage"> & {
  readonly chat: PlainChat;
  /** The agents that are ready. */
  readonly agents: readonly AgentId[];
  readonly grow: ReturnType<typeof useGrow>["grow"];
}): CanvasEdits {
  const add = (made: ReturnType<typeof addWith>, place?: Place) => {
    if ("refused" in made) onMessage({ words: made.refused });
    else void grow(chat, made, place);
    // This drawing has no new step: another page has it.
    return null;
  };
  return {
    workflow: null,
    nameOf: () => `“${chat.title}”`,
    onMessage,
    add: (kind) => add(addWith(drawingOfChat(chat), kind, chatStepId, agents)),
    // The chat has no plus below it.
    addAfter: () => null,
    // It waits for the chat also when it was dropped on the ground: the chat is done already.
    addAgent: (_from, place) => add(addAgent(drawingOfChat(chat), chatStepId, agents), place),
    remove: () => onMessage({ words: "This is the chat itself, so it stays." }),
    connect: () => undefined,
    disconnect: () => undefined,
  };
}
