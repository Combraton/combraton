// The search of a step's chat: which of its lines hold the words that the person typed.
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import { countThreadSearchOccurrences } from "@combraton-base/shared/threadSearch";

/** What commands printed, as `plainOutput` makes it, by the id of the line it was fetched for. */
export type Outputs = ReadonlyMap<string, string>;

// The marks with which a command colours what it prints. Nobody sees them, so nobody types them.
const colours = /\u001b\[[0-9;:?]*[A-Za-z]/g;

/** What a command printed, as a person sees it. */
export const plainOutput = (output: string): string => output.replace(colours, "");

const words = (...parts: readonly (string | null | undefined)[]) =>
  parts.filter((part) => part !== null && part !== undefined && part !== "").join("\n");

// Everything that a person could read in the line, also what is folded away in it.
function textOf(item: OrchestrationV2TurnItem): string {
  switch (item.type) {
    case "user_message":
    case "assistant_message":
    case "reasoning":
      return item.text;
    case "command_execution":
      return words(item.description, item.input, item.output && plainOutput(item.output));
    case "file_change":
      return words(
        item.title,
        item.fileName,
        item.diffStr,
        ...(item.changes ?? []).map(({ path }) => path),
      );
    case "file_search":
      return words(item.title, item.pattern, ...(item.results ?? []).map((one) => one.fileName));
    case "web_search":
      return words(item.title, ...(item.patterns ?? []));
    case "dynamic_tool":
      return words(item.title, item.toolName, JSON.stringify(item.input), shownOutput(item.output));
    case "system_notice":
    case "run_interrupt_result":
      return item.message;
    case "error":
      return item.failure.message;
    default:
      return item.title ?? "";
  }
}

const shownOutput = (output: unknown) =>
  typeof output === "string" ? output : output === undefined ? "" : JSON.stringify(output);

// An item never changes: a new state of a line is a new item. So its text is put together once.
const texts = new WeakMap<OrchestrationV2TurnItem, string>();

function knownText(item: OrchestrationV2TurnItem): string {
  const known = texts.get(item);
  if (known !== undefined) return known;
  const text = textOf(item);
  texts.set(item, text);
  return text;
}

/** The lines of a chat in which `query` stands, in any case, in their order. */
export function linesWith(
  items: readonly OrchestrationV2ProjectedTurnItem[],
  query: string,
  outputs: Outputs,
): OrchestrationV2ProjectedTurnItem[] {
  return items.filter(({ item, sourceItemId }) => {
    if (countThreadSearchOccurrences(knownText(item), query) > 0) return true;
    const output = outputs.get(sourceItemId);
    return output !== undefined && countThreadSearchOccurrences(output, query) > 0;
  });
}

/** The commands whose output the server held back, so that the search has to ask for it. */
export const heldOutputs = (items: readonly OrchestrationV2ProjectedTurnItem[]) =>
  items.filter(({ item }) => item.type === "command_execution" && item.outputOmitted === true);
