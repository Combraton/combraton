// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { showSigns } from "@combraton/drawing";

import { useCheckpointDiff } from "../state/queries";
import { DrawnFiles } from "./Patch";
import { changeOfFile } from "./changeOfFile";

/** What the answer that ended with the checkpoint `turnCount` changed in the file at `path`. */
export default function TurnFile({
  threadRef: { environmentId, threadId },
  turnCount,
  path,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly turnCount: number;
  readonly path: string;
}) {
  const { data, error } = useCheckpointDiff({
    environmentId,
    threadId,
    fromTurnCount: Math.max(0, turnCount - 1),
    toTurnCount: turnCount,
    // The numbers beside the file count every line.
    ignoreWhitespace: false,
    cacheScope: null,
  });
  if (data === null) {
    return (
      <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
        {error === null ? "Loading the change…" : "The change could not be loaded."}
      </p>
    );
  }
  const { note, file } = changeOfFile(data, path);
  return (
    <>
      {note === null ? null : (
        <p className="px-3 py-1.5 text-xs wrap-anywhere text-muted-foreground">{showSigns(note)}</p>
      )}
      {file === null ? null : <DrawnFiles files={[file]} named={false} />}
    </>
  );
}
