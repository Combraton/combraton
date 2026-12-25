// For the tests of changed parts: a finished run, a server that keeps what a new path is asked for,
// and the ways to the tab "Given".
import type { BranchedFrom, CallInput } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";

import { liveExample } from "./liveExample";

/** The page of an example, as a test sees it. */
export type Screen = Awaited<ReturnType<ReturnType<typeof liveExample>["show"]>>;

/** The part that the drawing holds for a step, as its card names it. */
export const theBrief = "Written for this step";
/** The button at the end of the tab. */
export const branch = "Branch from here with these changes";
/** What the page says while the changes of this step are not sent. */
export const unsentPlace = (step: string) => `Your changes to what “${step}” is given`;

/** The finished run, with what a new path is asked for in `asked`. */
export function finished(calls: (base: Calls) => Partial<Calls> = () => ({})) {
  const asked: CallInput<"branchFrom">[] = [];
  const live = liveExample("done", (base) => ({
    branchFrom: async (input) => {
      asked.push(input);
      return { runId: "done-run-2" };
    },
    ...calls(base),
  }));
  // The new path as the server sends it: a moment after its answer, or from another window.
  const begin = (branchedFrom: BranchedFrom | null = null) =>
    live.changeWork((work) => ({
      ...work,
      runs: work.runs.flatMap((run) => [
        run,
        { ...run, runId: "done-run-2", path: "second", branchedFrom },
      ]),
    }));
  return { ...live, asked, begin };
}

/** The button with exactly this name. */
export const button = (screen: Pick<Screen, "getByRole">, name: string) =>
  screen.getByRole("button", { name, exact: true });

/** Opens the tab. */
export const openGiven = (screen: Screen) => screen.getByText("Given", { exact: true }).click();

/** The field of the text that the drawing holds for the step. */
export const briefField = (screen: Screen) =>
  screen.getByRole("textbox", { name: `Text given to the agent: ${theBrief}` });

/** Types another text for the step. */
export async function rewrite(screen: Screen, text: string) {
  await openGiven(screen);
  await button(screen, `Edit: ${theBrief}`).click();
  await briefField(screen).fill(text);
}
