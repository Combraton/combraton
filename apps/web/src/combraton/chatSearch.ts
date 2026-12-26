// The search of a step's chat: which of its lines hold the words that the person typed, and what it
// could not look at.
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import {
  turnItemDetailRevision,
  turnItemNeedsDetailFetch,
  turnItemOutputText,
} from "@combraton-base/client-runtime/work-log/item-detail";
import { countThreadSearchOccurrences } from "@combraton-base/shared/threadSearch";
import type { NotSearched } from "@combraton/web";

type Line = OrchestrationV2ProjectedTurnItem;

/** The text of a line, as a person reads it, and whether the server cut it off at its end. */
export interface SearchedText {
  readonly text: string;
  readonly cut: boolean;
}

/** The lines that were read from the server because it holds a part of them back, by `nameOf`. */
export type ReadLines = ReadonlyMap<string, SearchedText>;

// The marks with which a command colours what it prints. Nobody sees them, so nobody types them.
const colours = /\u001b\[[0-9;:?]*[A-Za-z]/g;
// How the server ends a text that it cut off.
const cutOff = "… output truncated for transport";

const words = (...parts: readonly (string | null | undefined)[]) =>
  parts.filter((part) => part !== null && part !== undefined && part !== "").join("\n");

// What a person reads in the rarer lines, also what is folded away in them.
function textOfOther(item: OrchestrationV2TurnItem): string {
  switch (item.type) {
    case "notification":
      return words(item.summary, item.detail);
    case "proposed_plan":
      return item.markdown;
    case "todo_list":
      return words(item.explanation, ...item.steps.map(({ text }) => text));
    case "user_input_request":
      return words(
        ...item.questions.flatMap(({ header, question, options }) => [
          header,
          question,
          ...options.flatMap(({ label, description }) => [label, description]),
        ]),
      );
    case "approval_request":
      return words(item.title, item.prompt, item.reason);
    case "subagent":
      return words(item.title, item.prompt, item.progress, item.result);
    case "checkpoint":
      return words(item.title, ...item.files.map(({ path }) => path));
    case "compaction":
      return words(item.title, item.summary);
    case "system_notice":
    case "run_interrupt_request":
    case "run_interrupt_result":
      return item.message;
    case "error":
      return item.failure.message;
    default:
      return item.title ?? "";
  }
}

function textOf(item: OrchestrationV2TurnItem): string {
  switch (item.type) {
    case "user_message":
    case "assistant_message":
    case "reasoning":
      return item.text;
    case "command_execution":
      return words(item.description, item.input, item.output);
    case "file_change":
      return words(
        item.title,
        item.fileName,
        item.diffStr,
        ...(item.changes ?? []).map(({ path }) => path),
      );
    case "file_search":
      return words(item.title, item.pattern, turnItemOutputText(item));
    case "web_search":
      return words(item.title, ...(item.patterns ?? []), turnItemOutputText(item));
    case "dynamic_tool":
      return words(item.title, item.toolName, JSON.stringify(item.input), turnItemOutputText(item));
    default:
      return textOfOther(item);
  }
}

// An item never changes: a new state of a line is a new item. So its text is put together once.
const texts = new WeakMap<OrchestrationV2TurnItem, SearchedText>();

/** All that a person could read in a line, also what is folded away in it. */
export function searchedIn(item: OrchestrationV2TurnItem): SearchedText {
  const known = texts.get(item);
  if (known !== undefined) return known;
  const text = textOf(item).replace(colours, "");
  const searched = { text, cut: text.includes(cutOff) };
  texts.set(item, searched);
  return searched;
}

/** Names a line in the state in which it is now. */
export const nameOf = ({ item, sourceItemId }: Line): string =>
  `${sourceItemId} ${turnItemDetailRevision(item)}`;

/** Whether the server holds back a part of the line that will not change any more. */
export const canBeRead = ({ item }: Line): boolean =>
  turnItemNeedsDetailFetch(item) && turnItemDetailRevision(item) !== "live";

/** The lines of a chat in which `query` stands, in any case, in their order. */
export function linesWith(items: readonly Line[], query: string, read: ReadLines): Line[] {
  return items.filter((line) => {
    if (countThreadSearchOccurrences(searchedIn(line.item).text, query) > 0) return true;
    const whole = read.size > 0 && canBeRead(line) ? read.get(nameOf(line)) : undefined;
    return whole !== undefined && countThreadSearchOccurrences(whole.text, query) > 0;
  });
}

/** What of these lines the search did not look at, so that nobody takes "nothing" for more. */
export function notSearched(
  items: readonly Line[],
  { read, failed }: { readonly read: ReadLines; readonly failed: ReadonlySet<string> },
): NotSearched {
  const gaps = { waiting: 0, missed: 0, running: false, edits: false, cut: false, outputs: 0 };
  for (const line of items) {
    const { item } = line;
    if (canBeRead(line)) {
      const name = nameOf(line);
      const whole = read.get(name);
      if (whole) gaps.cut ||= whole.cut;
      else if (failed.has(name)) gaps.missed += 1;
      else gaps.waiting += 1;
    } else if (turnItemNeedsDetailFetch(item)) gaps.running = true;
    // The server leaves the text of an edit out without a sign.
    else if (item.type === "file_change" && item.diffStr === undefined) gaps.edits = true;
    else gaps.cut ||= searchedIn(item).cut;
  }
  return gaps;
}
