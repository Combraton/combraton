import { TriangleAlertIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import { lastLines } from "./output.ts";

/** What failed, with the end of what it printed, and one button that leads to the line. */
export function WentWrong({
  sentence,
  output,
  go,
}: {
  readonly sentence: string;
  readonly output: string | null;
  /** `null` when everything there is to see is already in view. */
  readonly go: { readonly words: string; readonly to: () => void } | null;
}) {
  return (
    <section
      aria-label="What went wrong"
      className="flex shrink-0 flex-col gap-1.5 rounded-lg border border-error/48 bg-error-surface px-2.5 py-2 text-sm"
    >
      <div className="flex items-center gap-2">
        <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-error" />
        <p className="min-w-0 flex-1 wrap-anywhere">
          <span className="font-semibold">What went wrong.</span> {sentence}
        </p>
        {go ? (
          <Button size="small" onClick={go.to}>
            {go.words}
          </Button>
        ) : null}
      </div>
      {output ? (
        <pre className="overflow-hidden font-mono text-xs whitespace-pre-wrap">
          {lastLines(output, 4)}
        </pre>
      ) : null}
    </section>
  );
}
