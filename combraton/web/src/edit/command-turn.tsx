// In the panel of a check: which command of the drawing it is, and the ways to the others. So every
// command can be read one after the other, without a list over the drawing.
import type { Workflow } from "@combraton/drawing";
import { ChevronLeftIcon, ChevronRightIcon, SquareTerminalIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";

type Way = "before" | "next";

// The way that was just pressed. The panel of the other check is a new one, and the keyboard goes on in
// it at the same button.
let pressed: Way | null = null;

const goesOn = (way: Way) => (button: HTMLButtonElement | null) => {
  if (!button || pressed !== way) return;
  pressed = null;
  button.focus({ preventScroll: true });
};

/** "Command 2 of 4", with the ways to the one before and the next. Only one command has no such line. */
export function CommandTurn({
  workflow,
  stepId,
  onOpen,
}: {
  readonly workflow: Workflow;
  readonly stepId: string;
  readonly onOpen: (stepId: string) => void;
}) {
  const checks = workflow.steps.filter(({ kind }) => kind === "check");
  const at = checks.findIndex(({ id }) => id === stepId);
  if (at === -1 || checks.length < 2) return null;
  const to = (way: Way) => {
    const other = checks[way === "next" ? at + 1 : at - 1];
    // It stays a button at both ends, so that the keyboard is not lost there.
    return {
      ref: goesOn(way),
      size: "small" as const,
      "aria-disabled": other === undefined,
      className: "aria-disabled:cursor-default aria-disabled:opacity-50",
      onClick: () => {
        if (!other) return;
        pressed = way;
        onOpen(other.id);
      },
    };
  };
  return (
    <div
      role="group"
      aria-label="The commands of this drawing"
      className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 pb-2.5 text-[0.8125rem]"
    >
      <SquareTerminalIcon aria-hidden className="size-4 text-muted-foreground" />
      <p className="font-semibold">{`Command ${at + 1} of ${checks.length}`}</p>
      <div className="ms-auto flex flex-wrap gap-2">
        <Button {...to("before")}>
          <ChevronLeftIcon aria-hidden />
          Before
        </Button>
        <Button {...to("next")}>
          Next command
          <ChevronRightIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
}
