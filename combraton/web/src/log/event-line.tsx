// One line of the log for each thing that happened in the run and stands in no chat.
import type { RunLogEvent } from "@combraton/drawing/views";
import { BookmarkIcon, HandIcon, PauseIcon, PlayIcon, SquareTerminalIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { StateWord } from "../parts/state-word.tsx";
import { HowItEnded } from "./how-it-ended.tsx";

type EventOf<Type extends RunLogEvent["type"]> = Extract<RunLogEvent, { readonly type: Type }>;

const plain = "flex min-h-6.5 min-w-0 items-start gap-2 px-1.5 py-0.5 leading-5.5";

function Small({ icon, children }: { readonly icon: ReactNode; readonly children: ReactNode }) {
  return (
    <p className={`${plain} [&_svg]:mt-1 [&_svg]:size-3.5 [&_svg]:shrink-0`}>
      <span aria-hidden className="text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}

// What the person said. It stands out from what agents say, as in a chat.
function You({ children }: { readonly children: ReactNode }) {
  return (
    <p className="rounded-[0.625rem] bg-muted px-2.5 py-1.5 leading-5.5 wrap-anywhere">
      <b className="me-2 text-xs text-muted-foreground">You</b>
      {children}
    </p>
  );
}

const passed = { word: "Passed", tone: "proved" } as const;
const failed = { word: "Failed", tone: "failed" } as const;

// The command stands there whole. A click shows the end of what it printed.
function Check({ event }: { readonly event: EventOf<"check"> }) {
  const { command, exitCode, milliseconds, output } = event;
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={`${plain} w-full cursor-pointer flex-wrap rounded-md text-start outline-none hover:bg-accent/64 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}
      >
        <SquareTerminalIcon aria-hidden className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 wrap-anywhere">
          Ran <code className="font-mono text-xs">{command}</code>
        </span>
        <span className="flex h-5.5 items-center gap-2">
          <HowItEnded exitCode={exitCode} milliseconds={milliseconds} />
          <StateWord {...(exitCode === 0 ? passed : failed)} />
        </span>
      </button>
      {isOpen ? (
        <pre className="ms-7 mb-1.5 font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere text-soft">
          {output === "" ? "Nothing was printed." : output}
        </pre>
      ) : null}
    </>
  );
}

function Continued({ redo, note }: EventOf<"continued">) {
  const words = redo ? "You let this step begin anew." : "You let the run go on.";
  if (note.trim() !== "") return <You>{`${words} ${note}`}</You>;
  return <Small icon={<PlayIcon />}>{words}</Small>;
}

/** What a line of the run says. A round is a divider and has none. */
export function EventLine({ event }: { readonly event: Exclude<RunLogEvent, { type: "round" }> }) {
  switch (event.type) {
    case "check":
      return <Check event={event} />;
    case "asked":
      return <Small icon={<HandIcon />}>{`Asked you: ${event.text}`}</Small>;
    case "answered":
      return <You>{event.text}</You>;
    case "note":
      return <Small icon={<BookmarkIcon />}>{`Saved a note: ${event.text}`}</Small>;
    case "undone":
      return (
        <Small icon={<HandIcon />}>
          {`May only read, so its changes were put back: ${event.files.join(", ")}`}
        </Small>
      );
    case "paused":
      return <Small icon={<PauseIcon />}>{`Paused. ${event.text}`}</Small>;
    case "continued":
      return <Continued {...event} />;
    case "ended":
      return <Small icon={<HandIcon />}>You ended the run.</Small>;
  }
}
