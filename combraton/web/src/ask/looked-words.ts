// What we know without the agent about how it found an answer: what it asked us for.
import { listed, quoted } from "@combraton/drawing";

import { counted } from "../receipt/words.ts";
import type { LookedAt } from "./ask-chat.ts";

const plain = {
  state: "where the work is",
  drawing: "the drawing",
  files: "the names of the changed files",
};

// More names than this are a list that nobody reads.
const mostNames = 3;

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
  const named = (one: string, many: string, ids: readonly (string | null)[]) => {
    // An agent can ask for a step that never was, and not every record says that we refused it. So of
    // an id that is not in the drawing nothing is said.
    const names = ids.flatMap((id) => (id === null ? [] : (nameOf(id) ?? [])));
    if (names.length === 0) return [];
    if (names.length > mostNames) return [`${many}${counted(names.length, "step")}`];
    return [`${names.length === 1 ? one : many}${listed(names.map(quoted))}`];
  };
  const chats = stepsOf("chat");
  const parts = [
    ...(["state", "drawing"] as const).flatMap((what) =>
      all.some((one) => one.what === what) ? [plain[what]] : [],
    ),
    ...named("what came out of ", "what came out of ", stepsOf("step")),
    ...named("the chat of ", "the chats of ", chats),
    ...(chats.includes(null) ? ["the chat of the agent that drew"] : []),
    ...(all.some(({ what }) => what === "files") ? [plain.files] : []),
  ];
  return parts.length === 0 ? null : `It looked at ${listed(parts)}.`;
}
