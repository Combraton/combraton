// One line of the log for each thing that happened in the run and stands in no chat.
import type { RunLogEvent } from "@combraton/drawing/views";
import {
  BookmarkIcon,
  CheckIcon,
  FileTextIcon,
  HandIcon,
  PauseIcon,
  PlayIcon,
  SquareTerminalIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { CommandText } from "../parts/command-text.tsx";
import { StateWord } from "../parts/state-word.tsx";
import { CheckOutput } from "./check-output.tsx";
import { howCheckEnded, sentenceOf } from "./event-words.ts";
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

// The command stands there whole. A click shows the end of what it printed.
function Check({ event }: { readonly event: EventOf<"check"> }) {
  const { command, exitCode, milliseconds } = event;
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
          Ran{" "}
          <code className="font-mono text-xs">
            <CommandText>{command}</CommandText>
          </code>
        </span>
        <span className="flex h-5.5 items-center gap-2">
          <HowItEnded exitCode={exitCode} milliseconds={milliseconds} />
          <StateWord word={howCheckEnded(event)} tone={exitCode === 0 ? "proved" : "failed"} />
        </span>
      </button>
      {isOpen ? <CheckOutput event={event} /> : null}
    </>
  );
}

const icons = {
  asked: <HandIcon />,
  allowedByItself: <CheckIcon />,
  note: <BookmarkIcon />,
  undone: <HandIcon />,
  paused: <PauseIcon />,
  continued: <PlayIcon />,
  ended: <HandIcon />,
} as const;

/** What an agent handed in that said and did nothing else. */
export const HandedInLine = ({ children }: { readonly children: string }) => (
  <Small icon={<FileTextIcon />}>{children}</Small>
);

/** What a line of the run says. A round is a divider and has none. */
export function EventLine({ event }: { readonly event: Exclude<RunLogEvent, { type: "round" }> }) {
  if (event.type === "check") return <Check event={event} />;
  const words = sentenceOf(event);
  if (event.type === "answered") return <You>{words}</You>;
  // What the person added to it is something that they said.
  if (event.type === "continued" && event.note.trim() !== "") return <You>{words}</You>;
  return <Small icon={icons[event.type]}>{words}</Small>;
}
