// The person's rules for drawing, on the page Templates, in each of their states.
import type { ProjectView } from "@combraton/drawing/views";

import { fails, type Lane, slowly } from "./lane.ts";

const rulesOf = (drawingRules: string): ProjectView => ({
  projectId: "pickup",
  problem: null,
  setup: null,
  suggestion: { prepareCommand: null, ignoredFiles: [] },
  drawingRules,
});

const long = "Never change how a pickup message is worded without asking me first. ".repeat(24);

/** The page of templates at the rules for drawing, in each state. */
export const rulesStates: Pick<Lane, "pages" | "answers"> = {
  pages: {
    "rules-empty": "rules",
    "rules-long": "rules",
    "rules-loading": "rules",
    "rules-broken": "rules",
    "rules-refused": "rules",
  },
  answers: {
    "rules-empty": { getProject: () => Promise.resolve(rulesOf("")) },
    "rules-long": { getProject: () => Promise.resolve(rulesOf(long)) },
    "rules-loading": { getProject: slowly(rulesOf(""), 3_600_000) },
    "rules-broken": {
      getProject: fails("This project could not be read.", "Try again in a moment."),
    },
    "rules-refused": {
      saveDrawingRules: fails("Combraton could not save your rules.", "Try again in a moment."),
    },
  },
};
