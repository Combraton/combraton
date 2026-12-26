// What the screens, the messages and the copied receipt say about a permission, in the same words.
import { showSigns } from "./signs.ts";

/** What "Allow for this run" means. It stands wherever that answer is offered. */
export const forThisRun =
  "For this run means: any agent of this run may run exactly this command in this folder, until the run ends.";

/** Stands before the list of what an agent wants beyond the command. */
export const ifAllowed = "If you allow this, the agent may also:";

/** Stands before a command that the app allowed in the place of the person. */
export const byItself = "Allowed by itself, because you allowed this command for this run:";

/** Behind a command that was allowed more than once: " (3 times)". */
export const howOften = (times: number): string => (times > 1 ? ` (${times} times)` : "");

/** Where a command runs. `folder` is named from the folder of the run on, and "." is that folder. */
export const inFolder = (folder: string): string =>
  folder === "." ? "in the folder of the run" : `in ${showSigns(folder)}`;
