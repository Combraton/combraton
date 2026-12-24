// Starting: the panel above the message box, a drawing that has not run, templates and rules.
import { checkWorkflow, type Template } from "@combraton/drawing";

import healthEndpoint from "./drawings/add-health-endpoint.json" with { type: "json" };
import searchMigration from "./drawings/assess-search-migration.json" with { type: "json" };
import doubleMessages from "./drawings/fix-double-messages.json" with { type: "json" };
import releaseVersion from "./drawings/release-a-version.json" with { type: "json" };
import failedMessages from "./drawings/retry-failed-messages.json" with { type: "json" };
import dependency from "./drawings/upgrade-a-dependency.json" with { type: "json" };
import { edit } from "./edit.ts";
import { type Answers, type Lane, nothing } from "./lane.ts";
import { drawingRows } from "./live-draft.ts";
import { twelveSteps } from "./pickup.ts";
import { rulesStates } from "./rules-states.ts";
import { startStates } from "./start-states.ts";
import { templateStates } from "./template-states.ts";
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

/** The first built-in template, as the app offers it. */
const buildThenReview: Template = {
  templateId: "build-then-review",
  from: "builtIn",
  workflow: {
    format: "combraton.workflow/1",
    name: "Build, then review",
    summary:
      "Claude builds {{what}}. Codex reviews it, a command proves it, and you decide whether to keep it.",
    useWhen: "One change that a command can check.",
    blanks: [
      { id: "what", ask: "What should be built?", example: "a health check page" },
      { id: "proof", ask: "Which command proves it?", example: "npm test" },
    ],
    steps: [
      {
        kind: "agent",
        id: "build",
        name: "Build the change",
        after: [],
        agent: "claude",
        files: "changes",
        brief: "Build {{what}}. Write tests for it.",
        gives: "the change",
      },
      {
        kind: "review",
        id: "review",
        name: "Review the change",
        after: ["build"],
        agent: "codex",
        files: "reads",
        brief: "Review the change. Look for anything that does not work.",
        gives: "reviewed change",
      },
      {
        kind: "check",
        id: "proof",
        name: "Prove it works",
        after: ["review"],
        command: "{{proof}}",
      },
      {
        kind: "question",
        id: "keep",
        name: "Keep the change",
        after: ["proof"],
        question: "Is this what you wanted?",
        answers: [
          { say: "Keep it", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
      },
    ],
    loops: [{ from: "review", backTo: "build", max: 2 }],
  },
};

/** The templates of the example project: the built-in one and some made from the real drawings. */
export const templates: readonly Template[] = [
  buildThenReview,
  ...Object.entries(agentDrawings).flatMap(([templateId, drawing], index): Template[] => {
    const { workflow } = checkWorkflow(drawing, "agent");
    const place = index < 2 ? "builtIn" : index < 4 ? "project" : "yours";
    return workflow === null ? [] : [{ templateId, from: place, workflow }];
  }),
];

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
  stopDrawing: nothing,
  archiveWork: nothing,
  saveDrawingRules: nothing,
  listTemplates: () => Promise.resolve({ templates, broken: [] }),
  saveTemplate: () => Promise.resolve({ template: templates[0] ?? null, problems: [] }),
  removeTemplate: nothing,
  describeTemplate: () =>
    Promise.resolve({ workflow: templates[0]?.workflow ?? null, problems: [], canRun: true }),
} satisfies Answers;

/** A drawing that an agent is making right now. */
const beingDrawn = work("drawing", {
  state: "drawing",
  workflow: null,
  canRun: false,
  title: "Retry failed pickup messages",
});

/** The examples of a drawing before its first run, and of the pages that help to start one. */
export const start: Lane = {
  works: [
    ...edit.works,
    work("draft"),
    beingDrawn,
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
          text: "Claude did not write a drawing we can read, also not after two hints.",
        },
      ],
    }),
    work("twelve-steps", { workflow: twelveSteps }),
  ],
  pages: {
    ...startStates(templates).pages,
    ...templateStates(templates).pages,
    ...rulesStates.pages,
    templates: "templates",
    rules: "rules",
  },
  answers: {
    ...startStates(templates).answers,
    ...templateStates(templates).answers,
    ...rulesStates.answers,
    ...edit.answers,
    drawing: drawingRows(beingDrawn),
  },
};
