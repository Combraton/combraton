// The left column over a template: its name, when to use it, and what it asks for each time.
import type { Blank } from "@combraton/drawing";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { DrawingWords } from "../edit/drawing-words.tsx";
import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { WholeName } from "../parts/whole-name.tsx";
import { BlankDialog } from "./blank-dialog.tsx";
import { addBlank, written } from "./blank-edits.ts";
import { makesNew, type TemplateEdits, type TemplateStore } from "./template-store.ts";

interface HeadProps {
  readonly edits: TemplateEdits;
  readonly store: TemplateStore;
}

const quiet = "rounded-md bg-ground text-[0.8125rem] text-muted-foreground";
const pill =
  "inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full border border-line-strong bg-card px-2.5 py-0.5 text-start text-xs font-semibold text-foreground outline-none hover:border-line-loud focus-visible:ring-2 focus-visible:ring-ring";

// One blank as a small pill. It shows its key to the mouse and to the keyboard.
function Pill({ blank, onOpen }: { readonly blank: Blank; readonly onOpen: () => void }) {
  return (
    <WholeName name={written(blank.id)}>
      <button type="button" className={pill} onClick={onOpen}>
        <span className="wrap-anywhere">{blank.ask.trim() === "" ? blank.id : blank.ask}</span>
      </button>
    </WholeName>
  );
}

function Blanks({ edits: { mine }, store }: HeadProps) {
  const [open, setOpen] = useState<string | null>(null);
  const { blanks } = mine.workflow;
  const add = () => {
    const { workflow, key } = addBlank(mine.workflow);
    store.change((now) => ({ ...now, workflow }), { say: "Added a blank." });
    setOpen(key);
  };
  return (
    <div role="group" aria-label="Blanks" className="flex flex-wrap items-center gap-1">
      <span className={quiet}>{blanks.length === 0 ? "It asks for nothing." : "Blanks:"}</span>
      {blanks.map((blank) => (
        <Pill key={blank.id} blank={blank} onOpen={() => setOpen(blank.id)} />
      ))}
      <button type="button" className={`${pill} border-dashed`} onClick={add}>
        <PlusIcon aria-hidden className="size-3" />
        Add a blank
      </button>
      {open !== null && blanks.some(({ id }) => id === open) ? (
        <BlankDialog
          drawing={mine}
          store={store}
          blankId={open}
          onRenamed={setOpen}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

// Only where saving makes a new template. One that is there stays where it is. A tick that was set
// while it was being saved must not go out of sight.
function Share({ edits, store }: HeadProps) {
  const { share } = edits;
  const isOffered = makesNew(edits, share);
  const [wasOffered] = useState(isOffered);
  if (!wasOffered && !isOffered) return null;
  return (
    <label className={`flex items-start gap-1.5 ${quiet}`}>
      <input
        type="checkbox"
        className="mt-1 accent-primary"
        checked={share}
        onChange={(event) => store.shareIt(event.target.checked)}
      />
      Share it with the project, as a file in its folder
    </label>
  );
}

function Summary({ edits: { mine }, store }: HeadProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        Change the summary
      </Button>
      {open ? (
        <DrawingWords drawing={mine} store={store} notices={null} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** What a person changes about the whole template, each letter like any other change. */
export function TemplateHead({ edits, store }: HeadProps) {
  const { name, useWhen } = edits.mine.workflow;
  const type = (field: "name" | "useWhen", text: string) =>
    store.change((now) => ({ ...now, workflow: { ...now.workflow, [field]: text } }), {
      key: `template ${field}`,
      say: field === "name" ? "Changed the name." : "Changed when to use it.",
    });
  return (
    <div className="flex min-w-0 flex-col gap-1.5" onBlur={store.leaveField}>
      <input
        aria-label="Template name"
        value={name}
        onChange={(event) => type("name", event.target.value)}
        className={`${fieldLook} text-[1.0625rem]! font-bold!`}
      />
      <label className={`flex flex-col gap-1 ${quiet}`}>
        Use it when
        <textarea
          rows={2}
          value={useWhen}
          onChange={(event) => type("useWhen", event.target.value)}
          className={`${fieldLook} field-sizing-content max-h-28 text-[0.8125rem]!`}
        />
      </label>
      <Blanks edits={edits} store={store} />
      <Share edits={edits} store={store} />
      <div>
        <Summary edits={edits} store={store} />
      </div>
    </div>
  );
}
