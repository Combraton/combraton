// Where a new round begins in the chat of a step: the message that sends the work back.
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import type { RoundBegins } from "@combraton/web";

// How the runner begins what it tells an agent, and how it says that the work came back.
const brief = "You do one step of a larger piece of work.";
const cameBack = "\n\nYour work was sent back.";
const byReview = "Put right what the text between the marks finds wrong.";
const byCheck = "A command that has to prove this work fails on it.";

const firstLine = (text: string | undefined) => text?.trim().split("\n", 1)[0] ?? "";

function sentBackIn(text: string): Omit<RoundBegins, "round"> | null {
  const at = text.indexOf(cameBack);
  if (at < 0) return null;
  // The first paragraph says that it came back, the second what to do about it, the third holds it.
  const [, what = "", held = ""] = text.slice(at + 2).split("\n\n");
  if (what.startsWith(byCheck)) return { by: "check", why: firstLine(held) };
  if (!what.startsWith(byReview)) return { by: "you", why: "" };
  // What a review said stands between two marks, which are a line each.
  const [, said] = /^<([^>\n]+)>\n([\s\S]*)/.exec(held)?.slice(1) ?? [];
  return { by: "review", why: firstLine(said) };
}

/** The rounds of a chat that began because the work was sent back, by the id of their message. */
export function roundsOf(
  items: readonly OrchestrationV2ProjectedTurnItem[],
  whole: boolean,
): ReadonlyMap<string, RoundBegins> {
  const briefs = items.flatMap(({ item }) =>
    item.type === "user_message" && item.text.startsWith(brief) ? [item] : [],
  );
  return new Map(
    briefs.flatMap((item, index) => {
      const back = sentBackIn(item.text);
      // The first message of a chat that the step goes on in cannot say which round it is.
      const round = whole && index > 0 ? index + 1 : null;
      return back === null ? [] : [[item.messageId, { ...back, round }] as const];
    }),
  );
}
