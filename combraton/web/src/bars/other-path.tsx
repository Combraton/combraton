// What the path does that is not on the screen, as the way to it.
import type { RunView, WorkView } from "@combraton/drawing/views";

import { drawnPaths } from "../drawing/two-paths.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";

/** The path beside this run while it goes on, or `null`. */
export const otherAtWork = ({ runs }: Pick<WorkView, "runs">, run: RunView): RunView | null =>
  runs.find(({ runId, endedAt }) => runId !== run.runId && endedAt === null) ?? null;

function doing({ pause, requests, state }: RunView, isLost: boolean): string {
  if (pause !== null) return isLost ? "was paused" : "is paused";
  if (requests.length > 0 || state === "needsYou") return isLost ? "asked you" : "asks you";
  return isLost ? "was working" : "is working";
}

/** A button that says what the other path does, and shows that path, where its Stop is. */
export function OtherPath({ work, run }: { readonly work: WorkView; readonly run: RunView }) {
  const { openWork } = useHost();
  const isLost = useLost() !== null;
  const other = otherAtWork(work, run);
  if (other === null) return null;
  const words = `The ${drawnPaths[other.path].toLowerCase()} ${doing(other, isLost)}`;
  const { runId } = other;
  return (
    <Button
      look={words.endsWith("asks you") ? "attention" : "normal"}
      onClick={() => openWork(work.workId, { page: "drawing", runId, paths: "one" })}
    >
      {words}
    </Button>
  );
}
