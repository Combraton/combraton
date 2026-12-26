import type { CallError } from "@combraton/drawing/views";

import type { WorkPlace } from "../host.ts";
import { plainChatWork, type PlainChat } from "./plain-chat.ts";
import { WorkScreen } from "./work-screen.tsx";

export type { PlainChat };

/** The drawing of a normal chat: one card, which opens the chat itself in the side panel. */
export function PlainChatScreen({
  chat,
  place,
  onPlace,
  problem,
}: {
  readonly chat: PlainChat;
  readonly place: WorkPlace;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  readonly problem: CallError | null;
}) {
  return (
    <WorkScreen
      work={plainChatWork(chat)}
      place={place}
      onPlace={onPlace}
      problem={problem}
      plainChat={chat}
    />
  );
}
