// What stands under the newest words of the person: only what surely waited when they were sent.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { agentAsks, asksQuestion } from "../../examples/questions.ts";
import { minute, step } from "../../examples/story.ts";
import { works } from "../../examples/works.ts";
import { StillWaits } from "./ask-notices.tsx";

/** What it says under words of that minute, when this run is another one than the one on the screen. */
const under = (saidAt: string, run: RunView) => {
  const of: WorkView = { ...works.get("ask-question")!, runs: [run] };
  return renderToStaticMarkup(<StillWaits work={of} run={null} saidAt={saidAt} />);
};
const asksSince = (startedAt: string | null): RunView => ({
  ...asksQuestion,
  steps: [step("window", "needsYou", { startedAt })],
});

it("is a question that was there when the words were sent, and none that came later", () => {
  const waits = "“How long to try” still waits for you.";
  expect(under(minute(13), asksSince(minute(12)))).toContain(waits);
  expect(under(minute(12), asksSince(minute(12)))).toContain(waits);
  expect(under(minute(11), asksSince(minute(12)))).toBe("");
});

it("is nothing of which nobody saved when it was asked", () => {
  expect(under(minute(50), asksSince(null))).toBe("");
  // The start of its step is no answer: the agent worked for a while before it asked.
  expect(under(minute(50), agentAsks)).toBe("");
});
