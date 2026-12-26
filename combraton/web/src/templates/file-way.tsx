import { type CheckResult, instructionsForYourAgent } from "@combraton/drawing";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/index.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { wayTexts } from "./kept.ts";
import { readTemplate } from "./read-template.ts";

// What a chosen file did to the field, and the way back when text stood there.
function FileNote({
  file,
  onBack,
}: {
  readonly file: Chosen;
  readonly onBack: (text: string) => void;
}) {
  const { name, before } = file;
  if (before === null) {
    return (
      <p role="alert" className="text-sm text-destructive-foreground">
        {name} could not be read.
      </p>
    );
  }
  if (before.trim() === "") return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
      <p>{name} took the place of your text.</p>
      <Button size="small" onClick={() => onBack(before)}>
        Bring my text back
      </Button>
    </div>
  );
}

// The last file that was chosen. `before` is what stood in the field, `null` if it gave nothing.
interface Chosen {
  readonly name: string;
  readonly before: string | null;
}

// The text of the field, and what the file that was chosen last did to it.
function useFileText(kept: string, place: string) {
  const [text, setText] = wayTexts.useKept(kept, place);
  const [file, setFile] = useState<Chosen | null>(null);
  const read = (chosen: File) =>
    chosen.text().then(
      (next) => {
        setFile({ name: chosen.name, before: text });
        setText(next);
      },
      () => setFile({ name: chosen.name, before: null }),
    );
  const back = (before: string) => {
    setText(before);
    setFile(null);
  };
  return { text, setText, file, read, back };
}

/** A file from the person's computer, or a text they paste, that holds a template. */
export function FileWay({
  kept,
  place,
  onFound,
}: {
  /** Names the field, so that its text is still there on the way back. */
  readonly kept: string;
  readonly place: string;
  readonly onFound: (found: CheckResult) => void;
}) {
  const { text, setText, file, read, back } = useFileText(kept, place);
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
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            if (chosen) void read(chosen);
          }}
          className="text-sm text-muted-foreground file:me-2 file:h-8 file:cursor-pointer file:rounded-(--control-radius) file:border file:border-input file:bg-popover file:px-3 file:font-medium file:text-foreground"
        />
      </Field>
      {file ? <FileNote file={file} onBack={back} /> : null}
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
export function OwnAgentWay({
  kept,
  place,
  onFound,
}: {
  readonly kept: string;
  readonly place: string;
  readonly onFound: (found: CheckResult) => void;
}) {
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
      <FileWay kept={kept} place={place} onFound={onFound} />
    </div>
  );
}
