// "Start again" at the foot of a run that is over: the ways to another run, and to a copy. It starts
// nothing by itself, each way leads to a question of its own.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { ChevronDownIcon, XIcon } from "lucide-react";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { floatingLook, useFloating } from "../parts/floating.ts";
import { capital } from "../receipt/words.ts";
import { isOldRun, newestName, useAllRuns } from "./all-runs.ts";
import { CopyQuestion, useCopyAsked } from "./copy-question.tsx";
import { openRunOf } from "./start-words.ts";
import { Ways } from "./ways.tsx";

const label = "Start again";

// In the box Escape closes only the box.
const takeKeyboard = (title: HTMLElement | null) => title?.focus();

/** What the ways are about, and where they lead. */
export interface StartAgainProps {
  readonly work: WorkView;
  /** The run on the screen. It is over. */
  readonly run: RunView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

// While a run is open there is no way to another one.
const StillOpen = ({ name }: { readonly name: string | null }) => (
  <p className="border-t px-4 py-3 text-[0.84375rem]">
    {name === null
      ? "The other path of this run is still open. Only one run can work at a time, so wait until that path is over, or end it."
      : `${capital(name)} is not over yet. Only one run can work at a time, so wait until it is over, or end it.`}
  </p>
);

const Head = ({ close }: { readonly close: () => void }) => (
  <header className="flex shrink-0 items-center gap-2 py-2.5 ps-4 pe-2.5">
    <h2 ref={takeKeyboard} tabIndex={-1} className="flex-1 text-[0.9375rem] font-bold outline-none">
      {label}
    </h2>
    <Button look="quiet" size="icon" aria-label="Close" onClick={close}>
      <XIcon aria-hidden />
    </Button>
  </header>
);

/**
 * The button, with its box over it. After a newest run that did not end well it is the main thing to
 * do. In an old run it never is.
 */
export function StartAgain(props: StartAgainProps) {
  const { run } = props;
  const all = useAllRuns();
  // An old run is on the screen without the newest one, which can be at work.
  const work = all.now ?? props.work;
  const open = openRunOf(work);
  const isOld = isOldRun(all, run.runId);
  const { isOpen, close, ofButton, ofBox } = useFloating(524);
  const asked = useCopyAsked(work);
  const onCopy = () => {
    close();
    asked.open();
  };
  return (
    <>
      <Button
        {...ofButton}
        data-start-again
        look={run.state === "ended" && !isOld ? "main" : "normal"}
      >
        {label}
        <ChevronDownIcon aria-hidden />
      </Button>
      <div {...ofBox} role="dialog" aria-label={label} className={floatingLook}>
        {isOpen ? (
          <>
            <Head close={close} />
            {open === undefined ? (
              <Ways {...props} {...{ work, close, onCopy }} />
            ) : (
              <StillOpen name={isOld ? newestName(all) : null} />
            )}
            <p className="shrink-0 border-t bg-background px-4 py-2.75 text-[0.8125rem] text-muted-foreground">
              This run stays in the list of runs, with its result and its receipt.
            </p>
          </>
        ) : null}
      </div>
      <CopyQuestion {...{ work, run, asked }} />
    </>
  );
}
