// "Before a run", on the page Templates, in each of its states.
import type { ProjectSetup, ProjectView } from "@combraton/drawing/views";

import { fails, inHomeFolder, type Lane } from "./lane.ts";

const projectWith = (setup: ProjectSetup | null) => () =>
  Promise.resolve<ProjectView>({
    projectId: "pickup",
    problem: null,
    setup,
    suggestion: { prepareCommand: "npm install", ignoredFiles: [".env", "notes.local.md"] },
    drawingRules: "",
  });
const answered = projectWith({ prepareCommand: "npm ci", copyFiles: [".env"] });

/** The page of templates at the answer about new copies, in each state. */
export const setupStates: Pick<Lane, "pages" | "answers"> = {
  pages: {
    setup: "setup",
    "setup-never-asked": "setup",
    "setup-no-git": "setup",
    "setup-home": "setup",
    "setup-refused": "setup",
  },
  answers: {
    setup: { getProject: answered },
    "setup-never-asked": { getProject: projectWith(null) },
    "setup-no-git": {
      getProject: fails(
        "~/code/pickup is not a git repository, so a run cannot get a folder of its own.",
        "Run “git init” in it and commit your files, then try again.",
        "notGit",
      ),
    },
    "setup-home": { getProject: inHomeFolder },
    "setup-refused": {
      getProject: answered,
      saveProjectSetup: fails("Combraton could not save your answer.", "Try again in a moment."),
    },
  },
};
