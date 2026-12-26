import type { ReactNode } from "react";

import type { ChatShow } from "../host.ts";
import { breakButtons } from "../parts/button.tsx";
import { Choice } from "../parts/choice.tsx";
import { SearchField } from "../parts/search-field.tsx";

const shows = [
  { value: "everything", label: "Everything" },
  { value: "problems", label: "Problems" },
  { value: "messages", label: "Messages only" },
] as const;

/** Which lines of a step's chat to see, and the search in them. It stays while the chat scrolls. */
export function ChatTools({
  show,
  query,
  onShow,
  onQuery,
  search = "Search this chat",
  children,
}: {
  readonly show: ChatShow;
  readonly query: string;
  readonly onShow: (show: ChatShow) => void;
  readonly onQuery: (query: string) => void;
  /** What the search looks through, in the words of its field. */
  readonly search?: string;
  /** What else can be done with the chat. */
  readonly children?: ReactNode;
}) {
  return (
    <div className={`flex shrink-0 flex-wrap items-center gap-2 px-4 py-2 ${breakButtons}`}>
      <Choice label="Which lines of the chat" options={shows} value={show} onChange={onShow} />
      <SearchField label={search} value={query} onChange={onQuery} />
      {children}
    </div>
  );
}
