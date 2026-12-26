// The templates page in each of its states.
import type { Template, Workflow } from "@combraton/drawing";
import type { CallAnswer } from "@combraton/drawing/views";

import { type Answers, fails, type Lane, slowly } from "./lane.ts";
import { longTemplate } from "./start-states.ts";

/** A drawing that no template can be made of yet: nothing checks what is changed. */
const unchecked = (workflow: Workflow): Workflow => ({
  ...workflow,
  steps: workflow.steps.filter((step) => step.kind === "agent" && step.files === "changes"),
  loops: [],
});

// Somebody else was at the template of the project before the first save.
function changedBy(
  templates: readonly Template[],
  later: readonly Template[],
  broken: CallAnswer<"listTemplates">["broken"] = [],
): Answers {
  let isLater = false;
  const refuse = fails("This template was changed in the meantime.", "Look again.", "notNow");
  return {
    listTemplates: async () => (isLater ? { templates: later, broken } : { templates, broken: [] }),
    saveTemplate: async ({ workflow, replaces, share }) => {
      if (!isLater) {
        isLater = true;
        return refuse();
      }
      const from = share ? "project" : "yours";
      return { template: { templateId: replaces ?? "made", from, workflow }, problems: [] };
    },
  };
}

// The page of one template: open "project" or "yours" there with "Edit".
function editStates(templates: readonly Template[]): Readonly<Record<string, Answers>> {
  const isShared = ({ from }: Template) => from === "project";
  const renamed = (one: Template): Template => ({
    ...one,
    workflow: { ...one.workflow, useWhen: "Somebody else wrote this." },
  });
  const broken = (one: Template): Template => ({ ...one, workflow: unchecked(one.workflow) });
  return {
    "template-changed": changedBy(
      templates,
      templates.map((one) => (isShared(one) ? renamed(one) : one)),
    ),
    "template-gone": changedBy(
      templates,
      templates.filter((one) => !isShared(one)),
    ),
    "template-file-broken": changedBy(
      templates,
      templates.filter((one) => !isShared(one)),
      templates.filter(isShared).map(({ templateId }) => ({
        file: templateId,
        text: "The drawing in this text is cut off or not written as correct JSON.",
      })),
    ),
    "template-broken": {
      listTemplates: async () => ({ templates: templates.map(broken), broken: [] }),
    },
    "template-not-saved": { saveTemplate: fails("The connection was lost.", "Try again.") },
  };
}

const only = (list: readonly Template[]) => () => Promise.resolve({ templates: list, broken: [] });

const editPages = {
  "template-changed": "templates",
  "template-gone": "templates",
  "template-file-broken": "templates",
  "template-broken": "templates",
  "template-not-saved": "templates",
} as const;

/** The templates page in each state. `templates` are those of the example project. */
export function templateStates(templates: readonly Template[]): Pick<Lane, "pages" | "answers"> {
  const [first] = templates;
  const written = (workflow: Workflow | null) => () =>
    Promise.resolve({ workflow, problems: [], canRun: workflow !== null });
  return {
    pages: {
      "templates-new": "templates",
      "templates-long": "templates",
      "templates-loading": "templates",
      "templates-broken": "templates",
      "templates-broken-files": "templates",
      "templates-refused": "templates",
      ...editPages,
    },
    answers: {
      "templates-new": { listTemplates: only(templates.filter(({ from }) => from === "builtIn")) },
      "templates-long": {
        listTemplates: only(first ? [longTemplate(first), { ...first, from: "yours" }] : []),
      },
      "templates-loading": { listTemplates: slowly({ templates, broken: [] }, 3_600_000) },
      "templates-broken": {
        listTemplates: fails("Combraton could not read your templates.", "Try again in a moment."),
      },
      "templates-broken-files": {
        listTemplates: () =>
          Promise.resolve({
            templates,
            broken: [
              {
                file: ".combraton/workflows/release.json",
                text: "The drawing in this text is cut off or not written as correct JSON.",
              },
              {
                file: ".combraton/workflows/move-every-old-pickup-message-into-the-new-queue.json",
                text: "Nothing checks the work of “Build it”. “Review it” waits for a step that is not there.",
              },
            ],
          }),
      },
      ...editStates(templates),
      // Whatever is made here cannot be saved, and the agent takes for ever.
      "templates-refused": {
        removeTemplate: fails("This template is no longer here.", "Open the page again."),
        createWork: fails("This project has no commit yet.", "Make a first commit.", "noCommit"),
        describeTemplate: written(first ? unchecked(first.workflow) : null),
      },
    },
  };
}
