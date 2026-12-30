// What the person says yes to with a schedule, as texts that are to be read. Nothing here knows the page.
import { keysHidden } from "@combraton/drawing";
import type { AgreedTo, SinceLastYes } from "@combraton/drawing/views";

import type { Command } from "../bars/read-commands.ts";

/** The name of a command among the texts. The one without a step gets a new folder ready. */
export const commandKey = (stepId: string | null) =>
  stepId === null ? "prepare" : `step:${stepId}`;

// Once the drawing is another one than when the page was opened.
const newDrawing =
  "The drawing was changed while this page was open. The schedule runs it as it is now.";

// Of a server that is older than this page: it does not say what is different.
const nobodyKnows =
  "Nobody can tell what has changed since you last said yes to this schedule. So read all of it.";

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

/** The lines that say that something is not the same, each to be read as a command is. */
export interface News {
  /** Each says by itself what it is about. */
  readonly alone: readonly Command[];
  /** All that is different since the last yes, in the words of the server. */
  readonly sinceYes: readonly Command[];
}

/** `opened` is what stood there when the page was opened, and `hasSchedule` whether there was a yes before. */
export function newsOf(
  { agree, since }: { readonly agree: AgreedTo; readonly since?: SinceLastYes | null },
  { opened, hasSchedule }: { readonly opened: AgreedTo; readonly hasSchedule: boolean },
): News {
  const { version } = agree;
  const alone = [
    // Each new drawing has a line of its own, so that it is read anew.
    ...(version === opened.version ? [] : [{ stepId: `drawing:${version}`, text: newDrawing }]),
    ...(since === undefined && hasSchedule ? [{ stepId: "unknown", text: nobodyKnows }] : []),
  ];
  const changes = since?.changes ?? [];
  return { alone, sinceYes: changes.map((text, place) => ({ stepId: `since:${place}`, text })) };
}

/** All that has to be read before the yes counts, by the rule for the commands of Run. */
export const textsOf = (agree: AgreedTo, { alone, sinceYes }: News): readonly Command[] => [
  ...alone,
  ...sinceYes,
  ...parts(agree),
];

/** What is not as it was before. */
export interface Difference {
  /** By the name of the text. */
  readonly changed: ReadonlyMap<string, "new" | "changed">;
  /** The commands that do not run any more. Nobody says yes to them, so without their keys. */
  readonly gone: readonly string[];
}

/** Compares what was agreed to the last time, or what the page showed first, with what it shows now. */
export function differenceOf(before: AgreedTo, now: AgreedTo): Difference {
  const old = new Map(parts(before).map(({ stepId, text }) => [stepId, text]));
  const after = parts(now);
  const changed = after.flatMap(({ stepId, text }) => {
    const was = old.get(stepId);
    return was === text ? [] : [[stepId, was === undefined ? "new" : "changed"] as const];
  });
  const stays = new Set(after.map(({ stepId }) => stepId));
  const gone = before.commands.filter(({ stepId }) => !stays.has(commandKey(stepId)));
  return { changed: new Map(changed), gone: gone.map(({ command }) => keysHidden(command)) };
}
