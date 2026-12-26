import type { Goal } from "@combraton/web";

/** The message box that Send was pressed in, as it is now, also when another chat is on screen. */
export interface MessageBox {
  readonly readText: () => string;
  /** `false` when files or other parts are attached. */
  readonly holdsOnlyText: () => boolean;
  /** Whether the person is still in this chat. */
  readonly isOnScreen: () => boolean;
  readonly write: (text: string) => void;
}

/**
 * The box as a template sees it: it takes no goal, so the text in the box is neither sent nor taken
 * out, and is there again when an agent is to draw.
 */
export const leftAsItIs = (box: MessageBox): MessageBox => ({
  ...box,
  readText: () => "",
  holdsOnlyText: () => true,
});

/** A piece of work that was just made. `open` is `false` when the person is busy with something else. */
export interface StartedWork {
  readonly workId: string;
  readonly open: boolean;
}

/**
 * Sends the goal and takes it out of the box. What was typed after it stays, and so does a goal that
 * was changed meanwhile. The work may open only when nothing is left and the chat is on screen.
 */
export async function sendGoal(
  box: MessageBox,
  draw: (goal: Goal) => Promise<string | null>,
  onStarted: (work: StartedWork) => void,
): Promise<void> {
  const sent = box.readText();
  const workId = await draw({ goal: sent.trim(), onlyText: box.holdsOnlyText() });
  if (workId === null) return;
  const now = box.readText();
  const left = now.startsWith(sent) ? now.slice(sent.length).trimStart() : now;
  if (left !== now) box.write(left);
  onStarted({ workId, open: left === "" && box.holdsOnlyText() && box.isOnScreen() });
}
