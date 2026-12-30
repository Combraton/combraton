// "Start again" at the foot of a run that is over: the ways to another run, and to a copy. It starts
// nothing by itself, each way leads to a question of its own.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { ChevronDownIcon, XIcon } from "lucide-react";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { floatingLook, useFloating } from "../parts/floating.ts";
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

/** The button, with its box over it. After a run that did not end well it is the main thing to do. */
export function StartAgain(props: StartAgainProps) {
  const { work, run } = props;
  const { isOpen, close, ofButton, ofBox } = useFloating(524);
  return (
    <>
      <Button {...ofButton} data-start-again look={run.state === "ended" ? "main" : "normal"}>
        {label}
        <ChevronDownIcon aria-hidden />
      </Button>
      <div {...ofBox} role="dialog" aria-label={label} className={floatingLook}>
        {isOpen ? (
          <>
            <header className="flex shrink-0 items-center gap-2 py-2.5 ps-4 pe-2.5">
              <h2
                ref={takeKeyboard}
                tabIndex={-1}
                className="flex-1 text-[0.9375rem] font-bold outline-none"
              >
                {label}
              </h2>
              <Button look="quiet" size="icon" aria-label="Close" onClick={close}>
                <XIcon aria-hidden />
              </Button>
            </header>
            {openRunOf(work) === undefined ? (
              <Ways {...props} close={close} />
            ) : (
              <p className="border-t px-4 py-3 text-[0.84375rem]">
                The other path of this run is still open. Only one run can work at a time, so wait
                until that path is over, or end it.
              </p>
            )}
            <p className="shrink-0 border-t bg-background px-4 py-2.75 text-[0.8125rem] text-muted-foreground">
              This run stays in the list of runs, with its result and its receipt.
            </p>
          </>
        ) : null}
      </div>
    </>
  );
}
