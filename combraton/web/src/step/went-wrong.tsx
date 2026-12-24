import { TriangleAlertIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import { lastLines } from "./output.ts";

/** What failed, with the end of what it printed, and one button that leads to the line. */
export function WentWrong({
  sentence,
  output,
  go,
  ofChat = false,
}: {
  readonly sentence: string;
  readonly output: string | null;
  /** `null` when everything there is to see is already in view. */
  readonly go: { readonly words: string; readonly to: () => void } | null;
  /** A line of a chat. It may have nothing to do with why the step failed, so it is not red. */
  readonly ofChat?: boolean;
}) {
  const title = ofChat ? "The last thing that failed in this chat" : "What went wrong";
  const look = ofChat ? "bg-muted/48" : "border-error/48 bg-error-surface";
  return (
    <section
      aria-label={title}
      className={`flex shrink-0 flex-col gap-1.5 rounded-lg border px-2.5 py-2 text-sm ${look}`}
    >
      <div className="flex items-center gap-2">
        <TriangleAlertIcon
          aria-hidden
          className={`size-4 shrink-0 ${ofChat ? "text-muted-foreground" : "text-error"}`}
        />
        <p className="min-w-0 flex-1 wrap-anywhere">
          <span className="font-semibold">{title}.</span> {sentence}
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
