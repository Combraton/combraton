// Starting: the panel above the message box, a drawing that has not run, templates and rules.
import { checkWorkflow, type Template } from "@combraton/drawing";

import healthEndpoint from "./drawings/add-health-endpoint.json" with { type: "json" };
import searchMigration from "./drawings/assess-search-migration.json" with { type: "json" };
import doubleMessages from "./drawings/fix-double-messages.json" with { type: "json" };
import releaseVersion from "./drawings/release-a-version.json" with { type: "json" };
import failedMessages from "./drawings/retry-failed-messages.json" with { type: "json" };
import dependency from "./drawings/upgrade-a-dependency.json" with { type: "json" };
import { type Answers, fails, type Lane, nothing } from "./lane.ts";
import { twelveSteps } from "./pickup.ts";
import { work } from "./story.ts";

/** Drawings that real agents made, as they wrote them. */
export const agentDrawings: Readonly<Record<string, unknown>> = {
  "add-health-endpoint": healthEndpoint,
  "assess-search-migration": searchMigration,
  "fix-double-messages": doubleMessages,
  "release-a-version": releaseVersion,
  "retry-failed-messages": failedMessages,
  "upgrade-a-dependency": dependency,
};

/** The templates of the example project, made from the real drawings. */
export const templates: readonly Template[] = Object.entries(agentDrawings).flatMap(
  ([templateId, drawing], index) => {
    const { workflow } = checkWorkflow(drawing, "agent");
    const place = index < 3 ? "builtIn" : index < 5 ? "project" : "yours";
    return workflow === null ? [] : [{ templateId, from: place, workflow }];
  },
);

/** How the server answers before the first run. */
export const startAnswers = {
  createWork: () => Promise.resolve({ workId: "drawing" }),
  changeWorkflow: () =>
    Promise.resolve({
      problems: [],
      canRun: true,
      change: { sentence: "The review now comes before the tests." },
    }),
  askForChange: nothing,
  archiveWork: nothing,
  saveDrawingRules: nothing,
  listTemplates: () => Promise.resolve({ templates }),
  saveTemplate: () => Promise.resolve({ template: templates[0] ?? null, problems: [] }),
  removeTemplate: nothing,
  describeTemplate: () =>
    Promise.resolve({ workflow: templates[0]?.workflow ?? null, problems: [], canRun: true }),
} satisfies Answers;

/** The examples of a drawing before its first run, and of the pages that help to start one. */
export const start: Lane = {
  works: [
    work("draft"),
    work("drawing", {
      state: "drawing",
      workflow: null,
      canRun: false,
      title: "Retry failed pickup messages",
    }),
    work("could-not-draw", {
      state: "couldNotDraw",
      workflow: null,
      canRun: false,
      sentBack: 2,
      title: "Retry failed pickup messages",
      problems: [
        {
          rule: 0,
          level: "mustFix",
          stepId: null,
          text: "Claude Code did not write a drawing we can read, also not after two hints.",
        },
      ],
    }),
    work("twelve-steps", { workflow: twelveSteps }),
  ],
  pages: { start: "start", "start-error": "start", templates: "templates", rules: "rules" },
  answers: {
    "start-error": {
      createWork: fails("This project has no commit yet.", "Make a first commit.", "noCommit"),
    },
  },
};
