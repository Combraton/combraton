// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
// A drawing that an agent is making or changing right now, or could not make.
import type { WorkView } from "@combraton/drawing/views";

import { pickupWorkflow } from "./pickup.ts";
import { work } from "./story.ts";

const title = "Retry failed pickup messages";
const since = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const claude = (seconds: number, chatId: string | null = "drawing-chat") => ({
  agent: "claude" as const,
  isDrawing: true,
  chatId,
  startedAt: since(seconds),
});
const noSummary = { text: "The drawing has no summary.", more: 0 };
const noLimit = {
  text: '"Review the change" needs a limit for how often it sends the work back, from 1 to 5.',
  more: 1,
};
const none = { state: "drawing", workflow: null, canRun: false, title } as const;

/** An agent that changes a drawing which is there already. */
export const changing = work("drawing-change", {
  state: "drawing",
  workflow: pickupWorkflow,
  canRun: false,
  title,
  drawnBy: claude(20),
});

/** The examples of an agent at work on a drawing, by their names. */
export const drawingWorks: readonly WorkView[] = [
  work("drawing", { ...none, drawnBy: claude(12) }),
  work("drawing-new", { ...none, drawnBy: claude(0, null) }),
  work("drawing-long", { ...none, drawnBy: claude(190) }),
  work("drawing-checked", {
    ...none,
    drawnBy: { ...claude(64), checker: { isAtWork: true, found: null } },
  }),
  work("drawing-back", {
    ...none,
    drawnBy: { ...claude(70), checker: { isAtWork: false, found: noSummary } },
    sentBack: 1,
  }),
  work("drawing-again", {
    ...none,
    drawnBy: { ...claude(95), checker: { isAtWork: false, found: noLimit } },
    sentBack: 2,
  }),
  changing,
  work("could-not-draw", {
    state: "couldNotDraw",
    workflow: null,
    canRun: false,
    sentBack: 2,
    title,
    drawnBy: { ...claude(200), isDrawing: false },
    problems: [
      {
        rule: 0,
        level: "mustFix",
        stepId: null,
        text: "Claude Code gave no answer for 10 minutes. Let it draw again.",
      },
    ],
  }),
];
