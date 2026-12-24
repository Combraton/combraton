import type { Goal } from "@combraton/web";

/** The message box that Send was pressed in, as it is now, also when another chat is on screen. */
export interface MessageBox {
  readonly readText: () => string;
  /** `false` when files or other parts are attached. */
  readonly holdsOnlyText: () => boolean;
  /** Whether the person is still in this chat. */
  readonly isOnScreen: () => boolean;
  readonly clear: () => void;
}

/**
 * Sends the goal, and then empties the box and opens the new work. A text that has changed meanwhile
 * stays, and a person who has gone to another chat stays there. The work is then in the sidebar.
 */
export async function sendGoal(
  box: MessageBox,
  draw: (goal: Goal) => Promise<string | null>,
  openWork: (workId: string) => void,
): Promise<void> {
  const text = box.readText();
  const workId = await draw({ goal: text.trim(), onlyText: box.holdsOnlyText() });
  if (workId === null || box.readText() !== text || !box.holdsOnlyText()) return;
  box.clear();
  if (box.isOnScreen()) openWork(workId);
}
