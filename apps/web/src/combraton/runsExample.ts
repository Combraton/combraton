// What the tests of all runs and of an old run look at, on the page of the example "runs".
import { expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

/** The panel of the whole workflow. */
export const workflow = page.getByRole("complementary", { name: "The whole workflow" });

/** The tab "Runs", with the number of runs. */
export const tab = workflow.getByRole("tab", { name: /^Runs/ });

/** The place of the list. */
export const listed = { whole: "runs" } as const;

/** The list of all runs. */
export const list = workflow.getByRole("list", { name: "All runs" });

/** A run in the list. */
export const row = (number: number) =>
  list.getByRole("button", { name: new RegExp(`^Run ${number}\\b`) });

/** The line that says that the run on the screen is an old one. */
export const oldLine = page.getByRole("region", { name: "An old run" });

/** Waits until the page says that this old run is on the screen. */
export const saysOld = (number: number) =>
  expect
    .element(oldLine.getByText(`You are looking at an old run: run ${number}.`, { exact: true }))
    .toBeVisible();

/** How round a sign is. The one of a stopped step is a square. */
export const radius = (element: Element | null) =>
  element ? getComputedStyle(element).borderRadius : "";
