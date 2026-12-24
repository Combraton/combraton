import type { Goal } from "@combraton/web";

/** The message box that Send was pressed in, as it is at the moment somebody asks. */
export interface MessageBox {
  readonly readText: () => string;
  /** `false` when files or other parts are attached. */
  readonly holdsOnlyText: () => boolean;
  /** Whether the person is still in this chat. */
  readonly isOnScreen: () => boolean;
  readonly clear: () => void;
}

/**
 * Sends the goal, and then empties the box and opens the new work. When the person has typed on or
 * gone to another chat meanwhile, both stay as they are, and the work is in the sidebar.
 */
export async function sendGoal(
  box: MessageBox,
  draw: (goal: Goal) => Promise<string | null>,
  openWork: (workId: string) => void,
): Promise<void> {
  const text = box.readText();
  const workId = await draw({ goal: text.trim(), onlyText: box.holdsOnlyText() });
  if (workId === null || !box.isOnScreen()) return;
  if (box.readText() !== text || !box.holdsOnlyText()) return;
  box.clear();
  openWork(workId);
}
