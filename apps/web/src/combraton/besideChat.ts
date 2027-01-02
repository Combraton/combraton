// What stands beside a chat: nothing, the list of what waits for the person, or the changed files.
import { create } from "zustand";

/** Only one thing at a time, beside one chat. The parts of the page that open it all ask here. */
type Beside =
  | { readonly shows: null }
  | { readonly shows: "needsYou"; readonly chat: string }
  | {
      readonly shows: "files";
      readonly chat: string;
      /** The answer whose files the person asked for. Each time it is another object. */
      readonly asked: { readonly answerId: string };
    };

const useBeside = create<Beside>(() => ({ shows: null }));

/** What stands beside this chat now. */
export const useBesideChat = (chat: string): Beside["shows"] =>
  useBeside((now) => (now.shows !== null && now.chat === chat ? now.shows : null));

/** The answer whose files were asked for last, while they stand beside a chat. */
export const useAskedFiles = () => useBeside((now) => (now.shows === "files" ? now.asked : null));

/** Leaves this chat alone on its page. */
export const closeBeside = (chat: string) =>
  useBeside.setState(
    (now) => (now.shows !== null && now.chat === chat ? { shows: null } : now),
    true,
  );

/** Opens the list of what waits for the person. */
export const openNeedsYou = (chat: string) => useBeside.setState({ shows: "needsYou", chat }, true);

/** Opens the changed files of a chat, at those of this answer. */
export const openFiles = (chat: string, answerId: string) =>
  useBeside.setState({ shows: "files", chat, asked: { answerId } }, true);
