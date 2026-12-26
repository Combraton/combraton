import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import { lastLines } from "./output.ts";

/** A button that leads to the line. */
export interface Go {
  readonly words: string;
  readonly to: () => void;
}

function Output({ children }: { readonly children: string }) {
  return (
    <pre className="overflow-hidden font-mono text-xs wrap-anywhere whitespace-pre-wrap">
      {lastLines(children, 4)}
    </pre>
  );
}

/**
 * The last thing that failed in a chat. It may have nothing to do with why the step failed, so it is
 * not red and is not called the reason.
 */
export function LastFailure({
  sentence,
  output,
  children,
}: {
  readonly sentence: string;
  readonly output: string | null;
  readonly children?: ReactNode;
}) {
  const title = "The last thing that failed in this chat";
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-1 rounded-md bg-muted/48 px-2 py-1.5 text-xs"
    >
      <div className="flex flex-wrap items-start gap-2">
        <p className="min-w-24 flex-1 wrap-anywhere">
          <span className="font-semibold">{title}.</span> {sentence}
        </p>
        {children}
      </div>
      {output ? <Output>{output}</Output> : null}
    </section>
  );
}

const loud = "border-error bg-error-surface";
const quiet = "border-line-strong bg-card";

/** Why a step failed, with the end of what was printed, and one button that leads to the line. */
export function WentWrong({
  sentence,
  output,
  go,
  over = null,
  children,
}: {
  readonly sentence: string;
  readonly output: string | null;
  /** `null` when everything there is to see is already in view. */
  readonly go: Go | null;
  /** The title when it was mended since. Then it is quiet. */
  readonly over?: string | null;
  /** What else failed. */
  readonly children?: ReactNode;
}) {
  const title = over ?? "What went wrong";
  return (
    <section
      aria-label={title}
      className={`flex shrink-0 flex-col gap-1.5 rounded-lg border px-2.5 py-2 text-[0.84375rem] leading-5 ${over === null ? loud : quiet}`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {over === null ? (
          <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-error" />
        ) : (
          <CheckIcon aria-hidden className="size-4 shrink-0 text-success" />
        )}
        <p className="min-w-24 flex-1 wrap-anywhere">
          <span className="font-bold">{title}.</span> {sentence}
        </p>
        {go ? (
          <Button size="small" onClick={go.to}>
            {go.words}
          </Button>
        ) : null}
      </div>
      {output ? <Output>{output}</Output> : null}
      {children}
    </section>
  );
}
