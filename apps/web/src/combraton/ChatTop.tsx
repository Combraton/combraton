// What we put on the page of every chat: the links in its top line, and the list of what waits for
// the person, beside the chat.
import { scopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { EnvironmentProject } from "@combraton-base/client-runtime/state/shell";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { chatInWork, keepsWords, PageLinks, useKeyboardBack } from "@combraton/web";
import { NarrowPanelRoom, NeedsYouOnChat } from "@combraton/web/needs-you";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";
import { create } from "zustand";

import { ESCAPE_LAYER_SELECTOR } from "../components/chat/composerFocusRedirect";
import { useWorkRows } from "./allWork";
import { CombratonScreens } from "./host";
import { useIsQuickChat } from "./plainChat";

// The chat over which the list is open. The top line and the page below it both ask.
const useListOver = create<{ readonly chat: string | null }>(() => ({ chat: null }));
const close = () => useListOver.setState({ chat: null });

/**
 * The app's own line of a chat, `children`, with our links after it. Without room for both they go
 * on a second line, as above a drawing. The app's small buttons lie in the corner of the first line.
 */
export function ChatTop({
  threadRef,
  project,
  oneButton,
  children,
}: {
  /** `null` where the links are left out: a chat in a window of its own leads nowhere else. */
  readonly threadRef: ScopedThreadRef | null;
  readonly project: EnvironmentProject | null;
  /** Only one of the app's buttons is in the corner, because a panel beside the chat has the rest. */
  readonly oneButton: boolean;
  readonly children: ReactNode;
}) {
  if (threadRef === null) return children;
  // With large letters on a phone, or beside the window's own buttons in a small window, the app's
  // buttons leave no room for the name and the switch. Then these stand below the buttons,
  // and the links take as many lines as they need.
  const below = "@max-[17.5rem]:pt-(--workspace-topbar-height) @max-[17.5rem]:*:first:pr-0";
  // At the very least the name of the chat and the switch, without the project.
  const onlyName =
    "@max-[10rem]:[&_li:first-child:not(:last-child)]:hidden @max-[10rem]:[&_li:first-child+li:not(:last-child)]:hidden";
  return (
    <div className="@container min-w-0 flex-1">
      {/* The first line is as high as the switch, also for a new chat, which has none. */}
      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 *:first:min-h-8.5 ${below} ${onlyName}`}
      >
        {children}
        <CombratonScreens environmentId={threadRef.environmentId}>
          <Links {...{ threadRef, project, oneButton }} />
        </CombratonScreens>
      </div>
    </div>
  );
}

function Links({
  threadRef,
  project,
  oneButton,
}: Pick<Parameters<typeof ChatTop>[0], "project" | "oneButton"> & {
  readonly threadRef: ScopedThreadRef;
}) {
  const isQuick = useIsQuickChat(threadRef.environmentId, project?.id ?? null);
  const chat = scopedThreadKey(threadRef);
  const isOpen = useListOver((over) => over.chat === chat);
  // The line of the app keeps clear of its buttons itself. In one line ours stand in that room.
  const room = oneButton ? "@2xl:-ms-10 @2xl:me-10" : "@2xl:-ms-24 @2xl:me-24";
  return (
    <PageLinks
      projectId={project === null || isQuick ? null : project.id}
      needsYou={isOpen}
      onNeedsYou={() => (isOpen ? close() : useListOver.setState({ chat }))}
      className={`@max-2xl:w-full @max-[17.5rem]:flex-wrap ${room}`}
    />
  );
}

/**
 * The list beside a chat, or over it where there is no room for both. It stands in the box below the
 * top line, and the chat only gets narrower: it stays the same page.
 */
export function ChatNeedsYou({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const chat = scopedThreadKey(threadRef);
  return <OverChat key={chat} {...{ chat, threadRef }} />;
}

function OverChat({
  chat,
  threadRef,
}: Parameters<typeof ChatNeedsYou>[0] & { readonly chat: string }) {
  const isOpen = useListOver((over) => over.chat === chat);
  useKeyboardBack(isOpen ? "needsYou" : null);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- closes the list when its chat leaves the page, so that no chat opens with it
  useEffect(() => close, []);
  return isOpen ? <List threadRef={threadRef} /> : null;
}

const numbers = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

// A number pressed in the list never answers the card of the chat, also when nothing in the list
// has that number.
function keepNumbers(event: ReactKeyboardEvent) {
  if (numbers.includes(event.key)) event.stopPropagation();
}

function List({ threadRef: { environmentId, threadId } }: { readonly threadRef: ScopedThreadRef }) {
  const { step } = chatInWork(useWorkRows(environmentId), threadId);
  const box = useRef<HTMLDivElement>(null);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || box.current === null) return;
    const layers = [...document.querySelectorAll(ESCAPE_LAYER_SELECTOR)];
    if (layers.some((layer) => layer !== box.current) || keepsWords(box.current)) return;
    event.preventDefault();
    close();
  });
  // It hears Escape also while the person writes in the message box. What lies above closes first.
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- a listener of the window while the list is open
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    // Its mark tells the app that Escape closes it and does not stop the agent, and that no letter
    // typed in it goes to the message box. Everywhere else the app works as if it were closed.
    <>
      <NarrowPanelRoom />
      <div
        ref={box}
        data-needs-you-list=""
        aria-keyshortcuts={numbers.join(" ")}
        onKeyDown={keepNumbers}
        className="pointer-events-none absolute inset-0 z-41 flex justify-end @container *:pointer-events-auto"
      >
        <CombratonScreens environmentId={environmentId}>
          <NeedsYouOnChat chatId={threadId} workId={step?.workId ?? null} onClose={close} />
        </CombratonScreens>
      </div>
    </>
  );
}
