// What the page says while an agent draws: what the agent does, and what the checker does with it.
import { rules, showSentence } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";

import { agentNames } from "../parts/agent-mark.tsx";
import { counted } from "../receipt/words.ts";

/** The words of this moment. */
export interface DrawingWords {
  readonly title: string;
  readonly more: string;
}

const goThrough = `${rules.length} rules`;

const whyBack = ({ drawnBy, sentBack }: WorkView): string => {
  const again = sentBack > 1 ? " a second time" : "";
  const found = drawnBy?.checker?.found;
  if (!found) return `The checker sent it back${again}.`;
  const more = found.more > 0 ? ` And ${counted(found.more, "more problem")}.` : "";
  return `The checker sent it back${again}: ${showSentence(found.text)}${more}`;
};

/** While an agent draws: who does what, and what else is to be known in that time. */
export function drawingWords(work: WorkView): DrawingWords {
  const { drawnBy, sentBack, workflow } = work;
  const name = drawnBy ? agentNames[drawnBy.agent] : "An agent";
  const stays = workflow ? "The drawing below stays until the new one is here." : "";
  const all = (...sentences: readonly string[]) => sentences.filter(Boolean).join(" ");
  if (drawnBy?.checker?.isAtWork) {
    return {
      title: `Checking ${goThrough}.`,
      more: all(`The checker reads what ${name} drew.`, stays),
    };
  }
  if (sentBack > 0) return { title: `${name} draws again.`, more: all(whyBack(work), stays) };
  return {
    title: `${name} is drawing.`,
    more: all(
      `This takes a minute or two, then the checker goes through ${goThrough}.`,
      stays || "You can leave this page.",
    ),
  };
}
