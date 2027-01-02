import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { PlayIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { waitSentence } from "../drawing/words.ts";
import { whyNotRun } from "../edit/checks.ts";
import { History } from "../edit/history.tsx";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { whyBusy } from "../edit/writing.ts";
import { useHost } from "../host.ts";
import { useKeyHint, usePageKeys } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { useLost } from "../parts/lost.ts";
import { Bar, barLine, barLink, barTitle } from "./bar.tsx";
import { CommandsToRead, useCommandsToRead } from "./commands-to-read.tsx";
import { footLook } from "./run-foot.tsx";
import { countsOf } from "./run-words.ts";

// Why Run is off, or `null`. What runs is what the server has, so it has to be what the page shows,
// with nothing missing.
function useWhyOff(work: WorkView): string | null {
  const edits = useDrawingEdits(work);
  const isLost = useLost() !== null;
  const { workflow, values } = work;
  if (isLost) return "Run is off until this page is connected again.";
  const busy = whyBusy(work);
  if (busy !== null) return `Run is off while ${busy}.`;
  const held = workflow ? whyNotRun(edits, { workflow, values }, work.version) : null;
  if (held !== null) return `Run is off. ${held}`;
  if (work.canRun) return null;
  const broken = work.problems.find((one) => one.level === "mustFix");
  return `Run is off. ${broken?.text ?? "This drawing cannot run yet."}`;
}

// Why Run is off, with the way to a new goal that is not saved: the Plan can be closed.
function WhyOff({ work, off, onGoal }: Pick<Starts, "work" | "onGoal"> & { readonly off: string }) {
  const { hasNewGoal } = useDrawingEdits(work);
  return (
    <p className="text-foreground">
      {off}
      {hasNewGoal ? (
        <>
          {" "}
          <button type="button" onClick={onGoal} className={barLink}>
            Go to the goal
          </button>
        </>
      ) : null}
    </p>
  );
}

/** Why the last press started nothing. It is always on the page, so that a screen reader hears it. */
export const ReadFirst = ({ children }: { readonly children: string | null }) => (
  <p role="status" className="font-semibold text-foreground">
    {children}
  </p>
);

// What the drawing holds, and then where it works or why it cannot start.
function Words({
  work,
  workflow,
  off,
  onGoal,
}: Pick<Starts, "work" | "onGoal"> & {
  readonly workflow: Workflow;
  readonly off: string | null;
}) {
  const { agents } = useHost();
  const { asked } = useCommandsToRead();
  const waits = off === null ? waitSentence(work, agents) : null;
  return (
    <>
      <p className={barTitle}>{countsOf(workflow, work.startedFromChat?.stepId ?? null)}</p>
      <div id="why-not-run" className={barLine}>
        <ReadFirst>{off === null ? asked : null}</ReadFirst>
        {off !== null ? <WhyOff {...{ work, off, onGoal }} /> : null}
        {off === null && asked === null ? (
          <p>
            <span className="sr-only">Not started. Nothing runs until you press Run. </span>
            In a separate copy of the repo
          </p>
        ) : null}
        {waits === null ? null : <p>{waits}</p>}
      </div>
    </>
  );
}

interface Starts {
  readonly work: WorkView;
  readonly starting: boolean;
  readonly onRun: () => void;
  /** Leads to the goal in the Plan. */
  readonly onGoal: () => void;
}

/** Run and its key. While starting it stays switched on, so that it keeps the keyboard for afterwards. */
export function RunButton({
  off,
  starting,
  onRun,
  size,
  toldBy,
}: Pick<Starts, "starting" | "onRun"> & {
  readonly off: string | null;
  readonly size: "big" | "normal";
  /** The id of the words that say why it is off, or why it started nothing. */
  readonly toldBy: string;
}) {
  const hint = useKeyHint();
  const { isRead } = useCommandsToRead();
  const press = off === null && !starting ? onRun : undefined;
  usePageKeys("drawingEditable", { "drawing.run": press });
  return (
    <Button
      look="main"
      size={size}
      // For tests: the first press starts, because every command was read.
      data-starts={isRead}
      aria-describedby={toldBy}
      aria-disabled={starting}
      disabled={off !== null}
      title={`Run the drawing${hint("drawing.run")}`}
      // The second click of a double click can belong to a button that stood here before.
      onClick={({ detail }) => (detail > 1 ? undefined : press?.())}
    >
      <PlayIcon aria-hidden />
      {starting ? "Starting…" : "Run"}
    </Button>
  );
}

/** The line under a panel that lies over a draft, and so over its bar: Run, and what is to be read. */
export function DraftFoot({ work, onGoal, ...starts }: Starts) {
  const off = useWhyOff(work);
  const { asked } = useCommandsToRead();
  // Words take a line of their own where the buttons leave them too little. Without any there is none.
  const words = off === null && asked === null ? "flex-1" : "flex-[1_1_14rem]";
  return (
    <section ref={keepKeyboard} tabIndex={-1} aria-label="This drawing" className={footLook}>
      <div id="why-not-run-here" className={`min-w-0 wrap-anywhere ${words}`}>
        <ReadFirst>{off === null ? asked : null}</ReadFirst>
        {off === null ? null : <WhyOff {...{ work, off, onGoal }} />}
      </div>
      <CommandsToRead />
      <RunButton {...starts} off={off} size="normal" toldBy="why-not-run-here" />
    </section>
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
  tools,
  said,
  onGoal,
  ...starts
}: Starts & {
  readonly workflow: Workflow;
  /** The panel of a step is open. */
  readonly isStepOpen: boolean;
  /** The buttons that add a step. */
  readonly tools: ReactNode;
  /** What was just done to the drawing, with the way back. */
  readonly said: ReactNode;
}) {
  const edits = useDrawingEdits(work);
  const off = useWhyOff(work);
  const canChange = work.state === "draft";
  return (
    <Bar
      tools={canChange ? [tools, <Back key="back" {...{ edits, isStepOpen }} />] : null}
      above={canChange ? said : null}
      first={<CommandsToRead />}
      words={<Words {...{ work, workflow, off, onGoal }} />}
    >
      <RunButton {...starts} off={off} size="big" toldBy="why-not-run" />
    </Bar>
  );
}
