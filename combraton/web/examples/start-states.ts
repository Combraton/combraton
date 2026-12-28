// The panel above the message box in each of its states.
import type { Template } from "@combraton/drawing";

import { fails, homeRefusal, inHomeFolder, type Lane, slowly } from "./lane.ts";
import { projectWith } from "./setup-states.ts";

const longWords =
  "Move every message that the old pickup service could not send into the new queue, and keep the order";

/** A template whose every text is far too long, so that nothing runs out of its place. */
export function longTemplate(template: Template): Template {
  const { workflow } = template;
  return {
    ...template,
    templateId: "long",
    workflow: {
      ...workflow,
      name: `${longWords} of all parcels`,
      summary: `${longWords}. ${workflow.summary}`,
      useWhen: `${longWords}, ${longWords.toLowerCase()} and a command can show that it works.`,
      blanks: workflow.blanks.map((blank) => ({
        ...blank,
        ask: `${blank.ask} ${longWords}?`,
        example: `${longWords} ${longWords}`,
      })),
    },
  };
}

/** The start in each state. `templates` are those of the example project. */
export function startStates(templates: readonly Template[]): Pick<Lane, "pages" | "answers"> {
  const [first] = templates;
  const only = (list: readonly Template[]) => () =>
    Promise.resolve({ templates: list, broken: [] });
  return {
    pages: {
      start: "start",
      "start-goal": "start",
      "start-empty": "start",
      "start-one": "start",
      "start-long": "start",
      "start-no-agent": "start",
      "start-loading": "start",
      "start-slow": "start",
      "start-broken": "start",
      "start-error": "start",
      "start-home": "start",
    },
    answers: {
      "start-empty": { listTemplates: only([]) },
      "start-one": { listTemplates: only(templates.slice(0, 1)) },
      "start-long": { listTemplates: only(first ? [longTemplate(first), first] : []) },
      "start-loading": { listTemplates: slowly({ templates, broken: [] }, 3_600_000) },
      "start-slow": { createWork: slowly({ workId: "drawing" }, 3_600_000) },
      "start-broken": {
        listTemplates: fails("The templates could not be read.", "Try again in a moment."),
      },
      "start-error": {
        createWork: fails("This project has no commit yet.", "Make a first commit.", "noCommit"),
      },
      "start-home": {
        getProject: projectWith(null, { problem: "notGit", refusal: homeRefusal }),
        createWork: inHomeFolder,
      },
    },
  };
}
