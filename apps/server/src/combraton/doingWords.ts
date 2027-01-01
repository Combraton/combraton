// What one action of an agent is called while it goes on: the words of the log, in the form of now.
import { commandDisplayText } from "@combraton-base/client-runtime/work-log/command-label";
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import {
  classifyToolActivity,
  collectToolFilePaths,
  fileChangeOperation,
  formatSearchToolLabel,
} from "@combraton-base/shared/toolActivity";
import { keysHidden, oneLine, showSigns } from "@combraton/drawing";

type Item = OrchestrationV2TurnItem;
type Edit = Extract<Item, { readonly type: "file_change" }>;
type Tool = Extract<Item, { readonly type: "dynamic_tool" }>;

const LONGEST = 300;

// The whole of it stands in the chat. A command can be a file of thousands of lines.
// Keys go before the cut: nobody would know the half of one again.
const short = (words: string) => {
  const hidden = keysHidden(words);
  return hidden.length > LONGEST ? `${hidden.slice(0, LONGEST - 1)}…` : hidden;
};

/** The name of a file without its folder, with every hidden sign in it to be seen. */
const nameOf = (path: string) => showSigns(path.split(/[\\/]/).findLast(Boolean) ?? path);

const doingToFile = { create: "Creating", edit: "Editing", move: "Moving", delete: "Deleting" };

function editWords(item: Edit): string | null {
  const count = item.changes?.length ?? 1;
  if (count > 1) return `Editing ${count} files`;
  // The app gives this name to an edit whose file the agent has not said yet.
  if (/^\w+ result$/.test(item.fileName)) return null;
  const operation = fileChangeOperation(item);
  // Whether the file is new is known only when it is written.
  const doing = operation === undefined ? "Writing" : doingToFile[operation];
  return `${doing} ${nameOf(item.changes?.[0]?.path ?? item.fileName)}`;
}

const actionOf = ({ type, title, toolName }: Tool) =>
  classifyToolActivity({
    itemType: type,
    ...(title === null ? {} : { title }),
    data: { toolName },
  });

/** The files that this action only reads, or `null` when it is something else. */
export function filesRead(item: Item): readonly string[] | null {
  if (item.type !== "dynamic_tool" || actionOf(item) !== "read") return null;
  return collectToolFilePaths(item.input);
}

/** The words for reading these files. */
export const readingWords = (paths: readonly string[]): string | null => {
  const [first, ...more] = new Set(paths);
  if (first === undefined) return null;
  return more.length === 0 ? `Reading ${nameOf(first)}` : `Reading ${more.length + 1} files`;
};

const searching = (label: string | undefined) =>
  label === undefined ? "Searching the files" : oneLine(label.replace(/^Searched/, "Searching"));

// The change into a folder with which many agents begin a command, and that folder, quoted or not. Within
// double quotes a shell leaves the `\` of a folder on Windows as it is, but not one before these four signs.
const INTO_FOLDER =
  /^cd\s+(?:"((?:[^"$`\\]|\\(?!["$`\\\n]))+)"|'([^']+)'|((?:\\.|[^\s\\;&|"'$`()<>])+))\s*&&\s*(?=\S)/;

/**
 * The same action without the way into the folder that its agent works in anyway: a card has room for
 * few words, and that path would take them all. A command in any other folder says so still.
 */
export function withoutOwnFolder(item: Item, own: string | null): Item {
  if (item.type !== "command_execution" || own === null) return item;
  const input = commandDisplayText(item.input);
  const [start = "", double, single, bare] = INTO_FOLDER.exec(input) ?? [];
  const folder = double ?? single ?? bare?.replace(/\\(.)/g, "$1");
  return folder?.replace(/(?<=.)\/$/, "") === own
    ? { ...item, input: input.slice(start.length) }
    : item;
}

// The words are the command itself, also where the agent gives it a name: what runs is what counts, and a
// name such as "Run the tests" can leave out half of it.
function wordsOf(item: Item): string | null {
  switch (item.type) {
    case "command_execution":
      return `Running ${oneLine(commandDisplayText(item.input))}`;
    case "file_change":
      return editWords(item);
    case "file_search":
      return searching(formatSearchToolLabel({ pattern: item.pattern }));
    case "web_search":
      return /^https?:/.test(item.patterns?.[0] ?? "") ? "Reading a web page" : "Searching the web";
    case "dynamic_tool": {
      const paths = filesRead(item);
      if (paths !== null) return readingWords(paths);
      return actionOf(item) === "search"
        ? searching(formatSearchToolLabel({ input: item.input }))
        : null;
    }
    default:
      return null;
  }
}

/** What an agent does with this action, such as "Editing messages.tsx". `null`: there are no words. */
export function doingWords(item: Item): string | null {
  const words = wordsOf(item);
  return words === null ? null : short(words);
}
