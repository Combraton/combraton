// What stands beside a chat when the person asks for it: the list of what waits for them, or the files
// that its answers changed.
import { scopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { chatInWork, keepsWords, useKeyboardBack } from "@combraton/web";
import { NarrowPanelRoom, NeedsYouOnChat } from "@combraton/web/needs-you";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";

import { ESCAPE_LAYER_SELECTOR } from "../components/chat/composerFocusRedirect";
import { useWorkRows } from "./allWork";
import { closeBeside, useBesideChat } from "./besideChat";
import { CombratonScreens } from "./host";

// What reads a difference brings a lot of code, and most chats are read without it.
const FilesOfChat = lazy(() => import("./FilesOfChat"));

interface PanelsProps {
  readonly threadRef: ScopedThreadRef;
  /** A chat in a window of its own, or beside another one, has no link to what waits. */
  readonly onlyFiles: boolean;
}

/**
 * A panel beside a chat, or over it where there is no room for both. It stands in the box below the
 * top line, and the chat only gets narrower: it stays the same page.
 */
export function ChatPanels({ threadRef, onlyFiles }: PanelsProps) {
  const chat = scopedThreadKey(threadRef);
  return <OverChat key={chat} {...{ chat, threadRef, onlyFiles }} />;
}

function OverChat({ chat, threadRef, onlyFiles }: PanelsProps & { readonly chat: string }) {
  const asked = useBesideChat(chat);
  const shows = onlyFiles && asked === "needsYou" ? null : asked;
  useKeyboardBack(shows);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- closes the panel when its chat leaves the page, so that no chat opens with it
  useEffect(() => () => closeBeside(chat), [chat]);
  return shows === null ? null : <Panel key={shows} {...{ chat, threadRef, shows }} />;
}

function NeedsYou({
  threadRef: { environmentId, threadId },
  onClose,
}: Pick<PanelsProps, "threadRef"> & { readonly onClose: () => void }) {
  const { step } = chatInWork(useWorkRows(environmentId), threadId);
  return <NeedsYouOnChat chatId={threadId} workId={step?.workId ?? null} onClose={onClose} />;
}

const numbers = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

// A number pressed in the panel never answers the card of the chat, also when nothing in the list
// has that number.
function keepNumbers(event: ReactKeyboardEvent) {
  if (numbers.includes(event.key)) event.stopPropagation();
}

// Escape closes it, also while the person writes in the message box. What lies above closes first.
function useEscape(onClose: () => void) {
  const box = useRef<HTMLDivElement>(null);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || box.current === null) return;
    const layers = [...document.querySelectorAll(ESCAPE_LAYER_SELECTOR)];
    if (layers.some((layer) => layer !== box.current) || keepsWords(box.current)) return;
    event.preventDefault();
    onClose();
  });
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- a listener of the window while the panel is open
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return box;
}

function Panel({
  chat,
  threadRef,
  shows,
}: Pick<PanelsProps, "threadRef"> & {
  readonly chat: string;
  readonly shows: "needsYou" | "files";
}) {
  const onClose = () => closeBeside(chat);
  const box = useEscape(onClose);
  const isList = shows === "needsYou";
  return (
    // Its mark tells the app that Escape closes it and does not stop the agent, and that no letter
    // typed in it goes to the message box. Everywhere else the app works as if it were closed.
    <>
      <NarrowPanelRoom growsWide={!isList} />
      <div
        ref={box}
        data-needs-you-list=""
        aria-keyshortcuts={isList ? numbers.join(" ") : undefined}
        onKeyDown={keepNumbers}
        className="pointer-events-none absolute inset-0 z-41 flex justify-end @container *:pointer-events-auto"
      >
        <CombratonScreens environmentId={threadRef.environmentId}>
          {isList ? (
            <NeedsYou {...{ threadRef, onClose }} />
          ) : (
            <Suspense fallback={null}>
              <FilesOfChat {...{ chat, threadRef, onClose }} />
            </Suspense>
          )}
        </CombratonScreens>
      </div>
    </>
  );
}
