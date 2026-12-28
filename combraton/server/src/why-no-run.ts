import type { ProjectView } from "@combraton/drawing/views";

import type { FolderPlace } from "./projects.ts";

type Refusal = NonNullable<ProjectView["refusal"]>;

/** What helps where no mending does. */
export const openAnother = "Open the folder of your project instead.";

const elsewhere = (message: string, nextAction = openAnother): Refusal => ({
  message,
  nextAction,
  offer: "openFolder",
});

/** The places that are no project whatever git says, or where "git init" would be the wrong advice. */
function wrongPlace({ name, kind, holds = [] }: FolderPlace, then: string): Refusal | null {
  if (kind === "aboveProjects") {
    return elsewhere(
      `${name} is a place for many things and not one project, so a run cannot work in it.`,
    );
  }
  if (kind === "bareRepository") {
    return elsewhere(
      `${name} belongs to a bare git repository, which has no files that a run could change.`,
      "Clone it, and open the folder of the clone instead.",
    );
  }
  if (kind === "insideGit") {
    return elsewhere(
      `${name} is where git keeps its own files and not your project, so a run cannot work in it.`,
    );
  }
  const [first, second] = holds;
  if (first === undefined) return null;
  if (second === undefined) {
    // Only the person knows which of both is the project.
    return elsewhere(
      `“${first}” in ${name} is a git repository, and the folder itself is not, so a run cannot get a folder of its own.`,
      `If “${first}” is your project, open it. If all of ${name} is, run “git init” there and commit your files, then ${then}.`,
    );
  }
  return elsewhere(
    `${name} is not a git repository, but “${first}” in it is. So it is not one project, and a run cannot work in it.`,
  );
}

/** Why no run can work in a folder, and what helps. `null` when one can. */
export function whyNoRun(
  place: FolderPlace,
  state: "ready" | "notGit" | "noCommit",
  /** What to do after mending it, such as "press Run". */
  then: string,
): Refusal | null {
  const { name, kind, repository, isUnsure } = place;
  // Also when it is a repository: a run would copy everything the person has.
  if (kind === "home") {
    return elsewhere(
      `${name} is your home folder and not one project, so a run cannot work in it.`,
    );
  }
  if (state === "ready" && repository === undefined) return null;
  const wrong = wrongPlace(place, then);
  if (wrong) return wrong;
  // Where nobody could look at all that is in it, both can be true.
  const begin = (where: string, there = "") =>
    isUnsure
      ? `If it is one project, run “git init” in ${where} and commit your files${there}, then ${then}. If it holds several, open the folder of one of them.`
      : `Run “git init” in ${where} and commit your files${there}, then ${then}.`;
  if (repository !== undefined) {
    const message = `${name} has no git of its own, so a run would copy all of ${repository}, which is a git repository.`;
    return { message, nextAction: begin(name, " there") };
  }
  if (state === "noCommit") {
    const message = `${name} has no commit yet, so a run has nothing to start from.`;
    return { message, nextAction: `Commit your files once, then ${then}.` };
  }
  if (kind === "inRepository") {
    return elsewhere(
      `${name} lies in a git repository that ignores it, so a run would find no files.`,
      "Open the folder of that repository instead.",
    );
  }
  const message = `${name} is not a git repository, so a run cannot get a folder of its own.`;
  return { message, nextAction: begin("it") };
}
