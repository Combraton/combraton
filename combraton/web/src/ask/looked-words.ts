// What we know without the agent about how it found an answer: what it asked us for, and which files.
import { keysHidden, listed, quoted, showSigns } from "@combraton/drawing";

import { counted } from "../receipt/words.ts";
import type { LookedAt } from "./ask-chat.ts";

const plain = {
  state: "where the work is",
  drawing: "the drawing",
  files: "the names of the changed files",
};

// More names than this are a list that nobody reads.
const mostNames = 3;
// `quoted` cuts what is longer, and at its end.
const longestPath = 60;

/** The names in quotes behind their words, or their number when they are many. */
function named(names: readonly string[], one: string, many: string, number: string) {
  if (names.length === 0) return [];
  if (names.length > mostNames) return [number];
  return [`${names.length === 1 ? one : many}${listed(names.map(quoted))}`];
}

// The agent chose the path. Keys go before the cut, and the end of a path says the most.
function shownPath(path: string): string {
  const shown = showSigns(keysHidden(path));
  return shown.length > longestPath ? `…${shown.slice(1 - longestPath)}` : shown;
}

function pathsOf(all: readonly LookedAt[], wanted: "file" | "place"): readonly string[] {
  const paths = all.flatMap((one) =>
    one.what === wanted && "path" in one && one.path !== null ? [one.path] : [],
  );
  return [...new Set(paths)].map(shownPath);
}

function fileWords(all: readonly LookedAt[]): readonly string[] {
  const files = pathsOf(all, "file");
  const places = pathsOf(all, "place");
  const isTop = all.some((one) => one.what === "place" && one.path === null);
  return [
    ...(isTop ? ["the top folder of the project"] : []),
    ...named(files, "the file ", "the files ", counted(files.length, "file")),
    ...(places.length > mostNames
      ? [`${places.length} files or folders`]
      : places.map((path) => quoted(path))),
  ];
}

/**
 * One sentence about what an agent looked at, or `null` when it asked for nothing. It never says
 * "read": a long chat comes in parts, and what the agent made of it only the agent can say.
 */
export function lookedWords(
  all: readonly LookedAt[],
  nameOf: (stepId: string) => string | undefined,
): string | null {
  const stepsOf = (wanted: "step" | "chat") => [
    ...new Set(all.flatMap((one) => (one.what === wanted && "stepId" in one ? [one.stepId] : []))),
  ];
  const ofSteps = (one: string, many: string, ids: readonly (string | null)[], counts = many) => {
    // An agent can ask for a step that never was, and not every record says that we refused it. So of
    // an id that is not in the drawing nothing is said.
    const names = ids.flatMap((id) => (id === null ? [] : (nameOf(id) ?? [])));
    return named(names, one, many, `${counts}${counted(names.length, "step")}`);
  };
  const chats = stepsOf("chat");
  const parts = [
    ...(["state", "drawing"] as const).flatMap((what) =>
      all.some((one) => one.what === what) ? [plain[what]] : [],
    ),
    // Not "what came out of" it: nothing is saved of whether it had begun when the agent looked.
    ...ofSteps("the step ", "the steps ", stepsOf("step"), ""),
    ...ofSteps("the chat of ", "the chats of ", chats),
    ...(chats.includes(null) ? ["the chat of the agent that drew"] : []),
    ...(all.some(({ what }) => what === "files") ? [plain.files] : []),
    ...fileWords(all),
  ];
  return parts.length === 0 ? null : `It looked at ${listed(parts)}.`;
}
