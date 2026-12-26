// The window "Keyboard": every key that works here, read from the table that the pages hear them from.
import { type KeyName, keyNames, ownKeys } from "@combraton/drawing/keys";

import { type Keys, useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";

interface Row {
  readonly does: string;
  /** Each key that does it. Empty when the person took its keys away. */
  readonly ways: readonly string[];
}

const row = (does: string, ...ways: readonly string[]): Row => ({ does, ways });

// These belong to the browser or to a card, and cannot be changed.
const first = [
  row("Move between controls and cards", "Tab", "Shift Tab"),
  row("Move between cards", "Arrow keys"),
  row("Open the focused card", "Enter"),
  row("Close, or step back", "Esc"),
];

// The settings show every way to press a key. Here one is enough.
const wayOf = (caps: Keys["ofApp"]["send"]) => caps.slice(0, 1).map((way) => way.join(" "));

function ownRows({ capsOf, ofApp }: Keys, name: KeyName): readonly Row[] {
  const own = row(ownKeys[name].does, ...wayOf(capsOf(name)));
  switch (name) {
    case "sidebar.search":
      return [own, row("Send from the message box", ...wayOf(ofApp.send))];
    case "drawing.zoomIn":
      return [row("Zoom", ...own.ways, ...wayOf(capsOf("drawing.zoomOut")))];
    // The first is said with "+", and the second is how the person came here.
    case "drawing.zoomOut":
    case "navigation.keyboard":
      return [];
    default:
      return [own];
  }
}

const rowsOf = (keys: Keys): readonly Row[] => [
  ...first,
  ...keyNames.flatMap((name) => ownRows(keys, name)),
  row("Search everything", ...wayOf(keys.ofApp.search)),
  row("Answer a question", "1 2 3"),
];

/** Every key that works on our pages, with the keys that the person has given them. */
export function Keyboard({ onClose }: { readonly onClose: () => void }) {
  const { keys } = useHost();
  return (
    <Dialog title="Keyboard" onClose={onClose} cross focusTitle={0} narrow>
      <div className="-me-3 flex min-h-0 flex-col gap-3 overflow-y-auto pe-3">
        <dl className="grid grid-cols-[minmax(0,8.125rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[0.84375rem]/5">
          {rowsOf(keys).map(({ does, ways }) => (
            <div key={does} className="col-span-full grid grid-cols-subgrid items-baseline">
              <dt className="order-last">{does}</dt>
              <dd>
                {ways.length === 0 ? (
                  <span className="text-muted-foreground">No key</span>
                ) : (
                  <kbd className="rounded-[5px] bg-muted px-1.5 py-px font-mono text-[0.78125rem] whitespace-nowrap">
                    {ways.join(" / ")}
                  </kbd>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-[0.8125rem] text-soft">
          In a chat, a letter that you type goes into the message box.
        </p>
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
