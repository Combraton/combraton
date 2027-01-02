// The receipt as plain text: to copy it, and to read what is copied.
import type { Receipt, RunView } from "@combraton/drawing/views";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useResult } from "../result/kept-result.ts";
import { textToCopy } from "./account.ts";
import type { Decided } from "./notes.tsx";
import { isOver } from "./words.ts";

/** Makes the whole text, or `null` until all of it is known: nothing is copied without the result. */
export function useReceiptText(
  receipt: Receipt | null,
  { run, ...rest }: { readonly run: RunView; readonly paths: number; readonly decided: Decided },
): (() => string) | null {
  const { value, problem } = useResult(run);
  if (receipt === null) return null;
  if (!isOver(run)) return () => textToCopy(receipt, { run, ...rest });
  if (value === null && problem === null) return null;
  return () => textToCopy(receipt, { run, ...rest, result: value ?? "unread" });
}

type Copied = "no" | "yes" | "refused";

/** Copying can be refused by the browser. Then the text stands there to be marked by hand. */
export function CopyText({ text }: { readonly text: () => string }) {
  const { copyText } = useHost();
  const [copied, setCopied] = useState<Copied>("no");
  const copy = () =>
    void copyText(text()).then(
      () => setCopied("yes"),
      () => setCopied("refused"),
    );
  return (
    <>
      <Button size="small" onClick={copy}>
        <CopyIcon aria-hidden />
        Copy text
      </Button>
      <span role="status" className="text-xs text-muted-foreground empty:hidden">
        {copied === "yes" ? "Copied." : ""}
      </span>
      {copied === "refused" ? (
        <label className="flex w-full flex-col gap-1 text-sm">
          The browser did not allow copying. Mark the text here and copy it.
          <textarea
            readOnly
            rows={8}
            value={text()}
            className="rounded-lg border border-input bg-popover p-2 font-mono text-xs"
          />
        </label>
      ) : null}
    </>
  );
}

/** The same words that "Copy text" copies. The keyboard can stop here and scroll it. */
export function PlainText({ text }: { readonly text: string }) {
  return (
    <pre
      tabIndex={0}
      aria-label="The receipt as plain text"
      className="border-t pt-3.5 font-mono text-xs leading-[1.6] wrap-anywhere whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {text}
    </pre>
  );
}
