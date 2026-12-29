// Shows a file in a program of this computer, with the app's own launcher.
import { EditorId, EDITORS, type ExternalLauncherError } from "@combraton-base/contracts";
import { CallError } from "@combraton/drawing/views";
import { Programs, type ToShow } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { ExternalLauncher } from "../process/externalLauncher.ts";

const isEditor = Schema.is(EditorId);

const pickAnother = "Choose another program.";
const unknownProgram = () =>
  new CallError({
    reason: "wrongInput",
    message: "Combraton does not know this program.",
    nextAction: pickAnother,
  });

const refusalOf = (editor: EditorId, error: ExternalLauncherError) => {
  const name = EDITORS.find(({ id }) => id === editor)?.label ?? editor;
  const isGone =
    error._tag === "ExternalLauncherCommandNotFoundError" ||
    error._tag === "ExternalLauncherUnsupportedEditorError";
  return new CallError({
    reason: isGone ? "notNow" : "failed",
    message: isGone ? `${name} is not on this computer any more.` : `${name} did not open.`,
    nextAction: isGone ? pickAnother : `Try again, or open it in ${name} yourself.`,
  });
};

/** The one place of ours that starts a program for the person. */
export const layerPrograms = Layer.effect(
  Programs,
  Effect.map(ExternalLauncher, ({ launchEditor }) => ({
    show: Effect.fn("Programs.show")(function* ({ place, folder, editor, line }: ToShow) {
      if (!isEditor(editor)) return yield* unknownProgram();
      yield* launchEditor({
        cwd: place,
        editor,
        // Always there: without it a name such as "notes:12" is read as a line of "notes".
        position: line === null ? {} : { line },
        ...(folder === null ? {} : { projectRoot: folder }),
        // Without it a Mac would open the file itself, and that starts an app or a script.
        ...(editor === "file-manager" ? { reveal: true } : {}),
      }).pipe(
        Effect.tapError((error) => Effect.logWarning("A program did not open", { error })),
        Effect.mapError((error) => refusalOf(editor, error)),
      );
    }),
  })),
);
