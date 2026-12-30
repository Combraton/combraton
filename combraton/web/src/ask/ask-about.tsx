import type { WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { addToBox } from "./box-store.ts";
import { goToBox } from "./go-to-box.ts";
import { useIsArchived } from "./use-is-archived.ts";

/**
 * A button that leads to the chat of the whole workflow, with `words` ready in its box. It sends nothing:
 * the person writes on and sends it. Nothing in the archive, where nobody answers.
 */
export function AskAbout({
  work,
  runId,
  words,
  children,
}: {
  readonly work: WorkView;
  /** The run that stays on the screen beside the chat. */
  readonly runId: string | null;
  /** How the question begins, such as "About the result: ". */
  readonly words: string;
  readonly children: ReactNode;
}) {
  const { openWork } = useHost();
  if (useIsArchived(work)) return null;
  const { workId } = work;
  return (
    <Button
      onClick={() => {
        addToBox(workId, words);
        openWork(workId, { runId, whole: "chat" });
        goToBox();
      }}
    >
      {children}
    </Button>
  );
}
