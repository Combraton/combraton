import { type CheckResult, instructionsForYourAgent } from "@combraton/drawing";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/index.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { readTemplate } from "./read-template.ts";

/** A file from the person's computer, or a text they paste, that holds a template. */
export function FileWay({ onFound }: { readonly onFound: (found: CheckResult) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() !== "") onFound(readTemplate(text));
      }}
    >
      <Field label="Choose a file">
        <input
          type="file"
          accept=".json,.md,.txt"
          onChange={(event) => void event.target.files?.[0]?.text().then(setText)}
          className="text-sm text-muted-foreground file:me-2 file:h-8 file:cursor-pointer file:rounded-(--control-radius) file:border file:border-input file:bg-popover file:px-3 file:font-medium file:text-foreground"
        />
      </Field>
      <Field label="Or paste the text here">
        <textarea
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={`${fieldLook} field-sizing-content max-h-64 font-mono text-xs`}
        />
      </Field>
      <div>
        <Button type="submit" look="main" disabled={text.trim() === ""}>
          Read it
        </Button>
      </div>
    </form>
  );
}

/** A text to copy into any other agent, and the place to paste what it answers. */
export function OwnAgentWay({ onFound }: { readonly onFound: (found: CheckResult) => void }) {
  const { copyText } = useHost();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const instructions = instructionsForYourAgent();
  return (
    <div className="flex flex-col gap-3">
      <Field label="1. Give this text to your agent">
        <textarea
          readOnly
          rows={5}
          value={instructions}
          className={`${fieldLook} font-mono text-xs`}
        />
      </Field>
      <div className="flex items-center gap-2">
        <Button
          onClick={() =>
            void copyText(instructions).then(
              () => setCopied("yes"),
              () => setCopied("no"),
            )
          }
        >
          Copy the text
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {copied === "yes" ? "Copied." : null}
          {copied === "no" ? "It could not be copied. Mark the text and copy it yourself." : null}
        </p>
      </div>
      <p className="text-sm font-medium">2. Bring back what it answers</p>
      <FileWay onFound={onFound} />
    </div>
  );
}
