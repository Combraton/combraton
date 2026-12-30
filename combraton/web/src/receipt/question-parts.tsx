// What every question before something is written has: what is not proved, that it is out of date by
// now, and its two buttons.
import { commandLimit } from "@combraton/drawing";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import { Middle } from "./file-changes.tsx";
import type { Asking } from "./use-asking.ts";

/** A box that nobody should read past, with a title of its own. */
export function WarnBox({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-warning/48 bg-warning/8 px-3 py-2 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
        {title}
      </p>
      {children}
    </div>
  );
}

/**
 * Every item in words and none cut off. An empty list means that a command passed, and that is not
 * all there is to know.
 */
export function NotProvedBox({
  items,
}: {
  /** `source` is who says it, where the page knows that. */
  readonly items: readonly { readonly words: string; readonly source?: string }[];
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{commandLimit}</p>;
  return (
    <WarnBox title="Not proved">
      <ul aria-label="Not proved" className="mt-1 list-disc pl-5">
        {items.map(({ words, source }) => (
          <li key={`${words} ${source}`}>
            {words} {source ? <span className="block text-muted-foreground">{source}</span> : null}
          </li>
        ))}
      </ul>
    </WarnBox>
  );
}

// Turned off by `aria-disabled` while it is under way, so that the keyboard stays on it.
const held = "aria-disabled:cursor-default aria-disabled:opacity-64";

interface AnswersProps {
  /** What the button does, on the button. */
  readonly words: string;
  readonly busy: string;
  readonly off: boolean;
  readonly isBusy: boolean;
  readonly onYes: () => void;
  readonly onCancel: () => void;
}

/** "Cancel" and the button that does it. While it is under way both are held, and `busy` says so. */
export function Answers({ words, busy, off, isBusy, onYes, onCancel }: AnswersProps) {
  const unlessBusy = (act: () => void) => () => {
    if (!isBusy) act();
  };
  return (
    <>
      <p role="status" className="text-sm empty:hidden">
        {isBusy ? busy : ""}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          look="quiet"
          className={held}
          aria-disabled={isBusy || undefined}
          onClick={unlessBusy(onCancel)}
        >
          Cancel
        </Button>
        <Button
          look="main"
          className={held}
          disabled={off}
          aria-disabled={isBusy || undefined}
          onClick={unlessBusy(onYes)}
        >
          {words}
        </Button>
      </div>
    </>
  );
}

/** What the question shows is no longer so. Only another look turns its button on again. */
export function Changed({ onAgain }: { readonly onAgain: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="font-medium">This has changed since you opened it.</span>
      <Button size="small" autoFocus onClick={onAgain}>
        Look again
      </Button>
    </div>
  );
}

/**
 * A question whose middle scrolls while its buttons stay. `isOld` says that it would do something else
 * by now, which turns the button off.
 */
export function Question({
  isOld,
  off,
  why,
  asking: { isBusy, lookAgain },
  children,
  ...answers
}: Omit<AnswersProps, "isBusy"> & {
  readonly isOld: boolean;
  /** What the person has to do before the button is on. */
  readonly why?: string | null;
  readonly asking: Pick<Asking, "isBusy" | "lookAgain">;
  readonly children: ReactNode;
}) {
  return (
    <>
      <Middle>{children}</Middle>
      {isOld && !isBusy ? <Changed onAgain={lookAgain} /> : null}
      {why && !isOld ? <p className="text-sm">{why}</p> : null}
      <Answers {...answers} isBusy={isBusy} off={off || isOld} />
    </>
  );
}
