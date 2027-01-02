import type { StepState, WorkRow } from "@combraton/drawing/views";
import { CheckIcon } from "lucide-react";

import { StateDot, StateWord, stepLook } from "../parts/index.ts";

// The row does not know whether a step was proved, so nothing here is ever green.
const lookOf = (state: StepState) => stepLook({ state, proved: false, reused: false });

// Loud states say their word. A calm one has only its sign, and says the word to a screen reader.
function ChatState({ state }: { readonly state: StepState }) {
  const look = lookOf(state);
  const isCalm = look.tone === "quiet" || look.tone === "stopped";
  if (isCalm) return <span className="sr-only">{look.word}</span>;
  return <StateWord {...look} dot={false} />;
}

function ChatSign({ state }: { readonly state: StepState }) {
  const { tone } = lookOf(state);
  return (
    <span aria-hidden className="flex size-3 shrink-0 items-center justify-center">
      {state === "done" ? (
        <CheckIcon className="size-3 text-muted-foreground" />
      ) : (
        <StateDot tone={tone} />
      )}
    </span>
  );
}

/** The chats of the agents of a piece of work, on a line under its row. */
export function WorkChats({
  row,
  rowKey,
  openChatId,
  onOpenChat,
}: {
  readonly row: WorkRow;
  readonly rowKey: string;
  readonly openChatId: string | null;
  readonly onOpenChat: (chatId: string) => void;
}) {
  return (
    <ul className="me-1.5 mb-1.5 ms-[1.0625rem] border-s-[1.5px] border-line-strong ps-1.5">
      {row.chats.map((chat) => (
        <li key={chat.chatId} className="list-none">
          <button
            type="button"
            data-sidebar-row={`${rowKey}:${chat.chatId}`}
            data-sidebar-parent={rowKey}
            aria-current={chat.chatId === openChatId ? "page" : undefined}
            onClick={() => onOpenChat(chat.chatId)}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-[0.8125rem] text-soft outline-none hover:bg-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:bg-primary/8 aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
          >
            <ChatSign state={chat.state} />
            <span className="min-w-0 flex-1 truncate">{chat.name}</span>
            <ChatState state={chat.state} />
          </button>
        </li>
      ))}
    </ul>
  );
}
