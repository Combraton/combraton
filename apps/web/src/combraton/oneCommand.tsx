// A draft whose one command a test can change, and what it takes to read it and to press Run. The time
// goes by only as the test says, so a busy computer changes nothing.
import type { ReactNode } from "react";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { ends, isClear } from "./clearSight";
import { liveExample } from "./liveExample";

/** Longer than a card can show, so that it can only be read in the Plan. */
export const long = `npm test && echo ${"and so on ".repeat(20)}the end`;

/** Run in the bar. */
export const run = page.getByRole("button", { name: "Run", exact: true });
/** What the page says after a press that came too early. */
const asked = page.getByText("Read this command first. Then press Run again.").last();

/** The command as it stands opened in the Plan. */
export const inPlan = () => document.querySelector<HTMLElement>("aside [data-command] code");
/** Whether all of it is in sight there, as far as this page itself goes. */
export const isInSight = () => {
  const text = inPlan();
  return text !== null && ends(text).every((one) => isClear(one, text));
};

/** The time goes by, and the page does what it does in it. */
export const goesBy = (time: number) => void vi.advanceTimersByTime(time);
/** Long enough to read: the page looks a tenth of a second after a change, and then counts. */
export const aSecond = () => goesBy(1200);

const inBar = () => document.querySelector("#why-not-run")?.textContent ?? "";

/**
 * The last press started nothing, and the bar says why. When it is not so, the failure tells what
 * happened: whether a run began, and what the bar says instead.
 */
export async function startedNothing(began: readonly object[]) {
  const now = () => ({ began: began.length, says: inBar() });
  const says = expect.stringContaining("Read this command first. Then press Run again.");
  await expect.poll(now, { timeout: 5000 }).toEqual({ began: 0, says });
  await expect.element(asked).toBeVisible();
}

/**
 * While a click waits for the browser, the test tool lets the time of the page go by. On a slow
 * computer that is long enough to read a command.
 */
export async function whileTimeStands(act: () => Promise<void>) {
  using _stands = vi.spyOn(vi, "advanceTimersByTime").mockReturnValue(vi);
  await act();
}

/** The two ways to press Run. No time goes by meanwhile. */
export const press = {
  button: () => whileTimeStands(() => run.click()),
  key: () => userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}"),
};

// The page takes only a newer drawing than the one that it has seen in an earlier test.
let version = 1;

/** The draft, and every start that reached the server. In "edit-one" its card is all in sight. */
export function draftWith(
  command: string,
  { name = "draft", around }: { name?: string; around?: (page: ReactNode) => ReactNode } = {},
) {
  const began: object[] = [];
  const example = liveExample(
    name,
    () => ({
      startRun: async (input) => {
        began.push(input);
        return { runId: "first" };
      },
    }),
    around ? { around } : {},
  );
  const says = (text: string) => {
    version += 1;
    example.changeWork((work) => ({
      ...work,
      version,
      workflow: work.workflow && {
        ...work.workflow,
        steps: work.workflow.steps.map((step) =>
          step.kind === "check" ? { ...step, command: text } : step,
        ),
      },
    }));
  };
  says(command);
  return { began, says, show: example.show };
}
