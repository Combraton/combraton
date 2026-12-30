// What the person says yes to with a schedule, as texts that are to be read. Nothing here knows the page.
import type { AgreedTo } from "@combraton/drawing/views";

import type { Command } from "../bars/read-commands.ts";

/** The name of a command among the texts. The one without a step gets a new folder ready. */
export const commandKey = (stepId: string | null) =>
  stepId === null ? "prepare" : `step:${stepId}`;

/** What stands on the page once the drawing is another one than when it was opened. */
export const newDrawing =
  "The drawing was changed while this page was open. The schedule runs it as it is now.";

/** The name of that line. Each new drawing has its own, so that it is read anew. */
export const drawingKey = ({ version }: AgreedTo) => `drawing:${version}`;

/** The name of the sentence with the times. Whoever sets another time reads it anew. */
export const sentenceKey = "sentence";

/** The files that git ignores, one on each line. */
export const filesText = ({ copyFiles }: AgreedTo) => copyFiles.join("\n");

// Everything of it that is a text, by its name on the page.
const parts = (agree: AgreedTo): readonly Command[] =>
  [
    ...agree.commands.map(({ stepId, command }) => ({ stepId: commandKey(stepId), text: command })),
    { stepId: "goal", text: agree.goal ?? "" },
    { stepId: "folder", text: agree.folder },
    { stepId: "files", text: filesText(agree) },
  ].filter(({ text }) => text.trim() !== "");

/**
 * All that has to be read before the yes counts, by the rule for the commands of Run. `first` is what
 * stood there when the page was opened.
 */
export const textsOf = (agree: AgreedTo, first: AgreedTo): readonly Command[] => [
  ...(agree.version === first.version ? [] : [{ stepId: drawingKey(agree), text: newDrawing }]),
  ...parts(agree),
];

/** What is not as it was when the page was opened. */
export interface Difference {
  /** By the name of the text. */
  readonly changed: ReadonlyMap<string, "new" | "changed">;
  /** The commands that do not run any more. */
  readonly gone: readonly string[];
}

/** Compares what the page showed first with what it shows now. */
export function differenceOf(first: AgreedTo, now: AgreedTo): Difference {
  const before = new Map(parts(first).map(({ stepId, text }) => [stepId, text]));
  const after = parts(now);
  const changed = after.flatMap(({ stepId, text }) => {
    const old = before.get(stepId);
    return old === text ? [] : [[stepId, old === undefined ? "new" : "changed"] as const];
  });
  const stays = new Set(after.map(({ stepId }) => stepId));
  const gone = first.commands.filter(({ stepId }) => !stays.has(commandKey(stepId)));
  return { changed: new Map(changed), gone: gone.map(({ command }) => command) };
}
