import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { PlayIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { waitSentence } from "../drawing/words.ts";
import { whyNotRun } from "../edit/checks.ts";
import { History } from "../edit/history.tsx";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { useHost } from "../host.ts";
import { useKeyHint, usePageKeys } from "../keys/page-keys.tsx";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { useLost } from "../parts/lost.ts";
import { Bar, barLine, barTitle } from "./bar.tsx";
import { CommandsToRead } from "./commands-to-read.tsx";
import { countsOf } from "./run-words.ts";

// Why Run is off, or `null`. What runs is what the server has, so it has to be what the page shows,
// with nothing missing.
function useWhyOff(work: WorkView): string | null {
  const edits = useDrawingEdits(work);
  const isLost = useLost() !== null;
  const { workflow, values, drawnBy } = work;
  if (isLost) return "Run is off until this page is connected again.";
  if (drawnBy?.isDrawing) return `Run is off while ${agentNames[drawnBy.agent]} draws.`;
  const held = workflow ? whyNotRun(edits, { workflow, values }, work.version) : null;
  if (held !== null) return `Run is off. ${held}`;
  if (work.canRun) return null;
  const broken = work.problems.filter((one) => one.level === "mustFix");
  const more = broken.length > 1 ? ` And ${broken.length - 1} more to mend.` : "";
  return `Run is off. ${broken[0]?.text ?? "This drawing cannot run yet."}${more}`;
}

// What the drawing holds, and then where it works or why it cannot start.
function Words({
  work,
  workflow,
  off,
}: {
  readonly work: WorkView;
  readonly workflow: Workflow;
  readonly off: string | null;
}) {
  const { agents } = useHost();
  const waits = off === null ? waitSentence(work, agents) : null;
  return (
    <>
      <p className={barTitle}>{countsOf(workflow, work.startedFromChat?.stepId ?? null)}</p>
      <div id="why-not-run" className={barLine}>
        {off === null ? (
          <p>
            <span className="sr-only">Not started. Nothing runs until you press Run. </span>
            In a separate copy of the repo
          </p>
        ) : (
          <p className="text-foreground">{off}</p>
        )}
        {waits === null ? null : <p>{waits}</p>}
      </div>
    </>
  );
}

// Undo and redo. A panel that lies over the bar has them itself.
const Back = ({
  edits,
  isStepOpen,
}: ComponentProps<typeof History> & { readonly isStepOpen: boolean }) => (
  <div className={isStepOpen ? "@max-beside/work:hidden" : undefined}>
    <History edits={edits} />
  </div>
);

/** The bar under a draft: what it holds, where it works, and Run. */
export function DraftRun({
  work,
  workflow,
  isStepOpen,
  starting,
  onRun,
  tools,
  said,
}: {
  readonly work: WorkView;
  readonly workflow: Workflow;
  /** The panel of a step is open. */
  readonly isStepOpen: boolean;
  readonly starting: boolean;
  readonly onRun: () => void;
  /** The buttons that add a step. */
  readonly tools: ReactNode;
  /** What was just done to the drawing, with the way back. */
  readonly said: ReactNode;
}) {
  const edits = useDrawingEdits(work);
  const off = useWhyOff(work);
  const hint = useKeyHint();
  const press = off === null && !starting ? onRun : undefined;
  usePageKeys("drawingEditable", { "drawing.run": press });
  const canChange = work.state === "draft";
  return (
    <Bar
      tools={canChange ? [tools, <Back key="back" {...{ edits, isStepOpen }} />] : null}
      above={canChange ? said : null}
      first={<CommandsToRead />}
      words={<Words work={work} workflow={workflow} off={off} />}
    >
      {/* While starting it stays switched on, so that it keeps the keyboard for afterwards. */}
      <Button
        look="main"
        size="big"
        aria-describedby="why-not-run"
        aria-disabled={starting}
        disabled={off !== null}
        title={`Run the drawing${hint("drawing.run")}`}
        onClick={press}
      >
        <PlayIcon aria-hidden />
        {starting ? "Starting…" : "Run"}
      </Button>
    </Bar>
  );
}
