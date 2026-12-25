// The window "Keyboard": every key that works here, read from the table that the pages hear them from.
import { type KeyName, keyNames, type KeyPlace, ownKeys } from "@combraton/drawing/keys";
import type { ReactNode } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";

type Caps = readonly (readonly string[])[];

interface Line {
  readonly does: string;
  /** Each way to press it. */
  readonly caps: Caps;
}

const line = (does: string, ...caps: Caps): Line => ({ does, caps });

// These belong to the browser or to one card, and cannot be changed.
const fixed = {
  page: [
    line("Move between controls and cards", ["Tab"], ["Shift", "Tab"]),
    line("Close, or step back", ["Esc"]),
  ],
  drawing: [
    line("Move between cards", ["Arrow keys"]),
    line("First or last card, from a card", ["Home"], ["End"]),
    line("Open the card with the keyboard", ["Enter"]),
    line("Answer the card with the keyboard, also in “Needs you”", ["1"], ["2"], ["3"]),
  ],
  draft: [line("Move the card with the keyboard", ["Alt", "Arrow keys"])],
};

const Cap = ({ children }: { readonly children: string }) => (
  <kbd className="rounded-[5px] bg-muted px-1.5 py-px font-mono text-[0.78125rem] whitespace-nowrap">
    {children}
  </kbd>
);

function Keys({ caps }: { readonly caps: Caps }) {
  if (caps.length === 0) return <span className="text-muted-foreground">No key</span>;
  return caps.map((way, index) => (
    <span key={way.join(" ")} className="flex flex-wrap items-center gap-1">
      {index > 0 ? <span className="text-xs text-muted-foreground">or</span> : null}
      {way.map((cap) => (
        <Cap key={cap}>{cap}</Cap>
      ))}
    </span>
  ));
}

function Part({
  title,
  note,
  lines,
}: {
  readonly title: string;
  readonly note?: ReactNode;
  readonly lines: readonly Line[];
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[0.8125rem] font-semibold text-muted-foreground">{title}</h3>
      {note}
      <dl className="grid grid-cols-[minmax(0,8.125rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[0.84375rem] leading-normal">
        {lines.map(({ does, caps }) => (
          <div key={does} className="col-span-full grid grid-cols-subgrid items-baseline">
            <dt className="order-last">{does}</dt>
            <dd className="flex flex-wrap items-center gap-1">
              <Keys caps={caps} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const namesAt = (place: KeyPlace): readonly KeyName[] =>
  keyNames.filter((name) => ownKeys[name].place === place);

/** Every key that works on our pages, with the keys that the person has given them. */
export function Keyboard({ onClose }: { readonly onClose: () => void }) {
  const { keys } = useHost();
  const own = (place: KeyPlace) =>
    namesAt(place).map((name) => line(ownKeys[name].does, ...keys.capsOf(name)));
  const app = keys.ofApp.map(({ does, caps }) => line(does, ...caps));
  return (
    <Dialog title="Keyboard" onClose={onClose} cross focusTitle={0}>
      <div className="-me-3 flex min-h-0 flex-col gap-4.5 overflow-y-auto pe-3">
        <Part title="On every page" lines={[...fixed.page, ...app]} />
        <Part
          title="On a drawing, and on the pages of a project"
          note={
            <p className="text-[0.8125rem] text-soft">
              In a chat, a letter that you type goes into the message box.
            </p>
          }
          lines={own("workflowPageOpen")}
        />
        <Part title="On a drawing" lines={[...fixed.drawing, ...own("drawingOpen")]} />
        <Part
          title="On a drawing that you can change"
          lines={[...own("drawingEditable"), ...fixed.draft]}
        />
      </div>
      <div className="flex">
        <Button
          size="small"
          onClick={() => {
            onClose();
            keys.openSettings();
          }}
        >
          See and change all keys
        </Button>
      </div>
    </Dialog>
  );
}
