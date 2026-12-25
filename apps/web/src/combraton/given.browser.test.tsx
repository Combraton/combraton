// What a step was given, changed by the person for a second path, in a real browser.
import type { CallInput } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { aMoment, liveExample } from "./liveExample";
import { places } from "./unsavedPlaces";

const place = "Your changes to what “Build the retry queue” is given";
const started = "New path started. The first path is kept.";

type Screen = Awaited<ReturnType<ReturnType<typeof liveExample>["show"]>>;

const button = (screen: Screen, name: string) => screen.getByRole("button", { name, exact: true });
const openGiven = (screen: Screen) => screen.getByText("Given", { exact: true }).click();
const theBrief = "Written for this step";
const thePlan = "Retry rules, from Plan the retry rules";
const branch = "Branch from here with these changes";
const words = (screen: Screen) => screen.container.textContent;

/** The finished run, with what a new path is asked for in `asked`. */
function finished() {
  const asked: CallInput<"branchFrom">[] = [];
  const live = liveExample("done", () => ({
    branchFrom: async (input) => {
      asked.push(input);
      return { runId: "done-run-2" };
    },
  }));
  // The new path as the server sends it, a moment after it has answered.
  const begin = () =>
    live.changeWork((work) => ({
      ...work,
      runs: work.runs.flatMap((run) => [run, { ...run, runId: "done-run-2", path: "second" }]),
    }));
  return { ...live, asked, begin };
}

describe("what a step was given", () => {
  it("is changed, left out and put back, and stays crossed out on the page", async () => {
    await using screen = await finished().show({ stepId: "build" });
    await openGiven(screen);
    await expect.element(screen.getByRole("heading", { name: "Hand-offs" })).toBeVisible();
    await button(screen, `Edit: ${theBrief}`).click();
    const field = screen.getByRole("textbox", { name: `Text given to the agent: ${theBrief}` });
    await expect.element(field).toHaveFocus();
    await field.fill("Build it on the parcel.");
    await button(screen, `Done: ${theBrief}`).click();
    await expect.element(screen.getByText("Build it on the parcel.")).toBeVisible();

    await button(screen, `Remove: ${thePlan}`).click();
    const gone = screen.getByText("Left out the next time this step runs.");
    await expect.element(gone).toBeVisible();
    expect([...document.querySelectorAll("del")].map((one) => one.textContent)).toEqual([
      "One key per parcel and event stops a second send.",
    ]);
    await button(screen, `Put back: ${thePlan}`).click();
    await expect.element(gone).not.toBeInTheDocument();

    // A note from memory is never written anew here.
    const note = "Use Postgres only. No second datastore.";
    await expect.element(button(screen, `Remove: ${note}`)).toBeVisible();
    await expect.element(button(screen, `Edit: ${note}`)).not.toBeInTheDocument();

    await button(screen, `Undo the change: ${theBrief}`).click();
    await expect.element(screen.getByText("Build it on the parcel.")).not.toBeInTheDocument();
    expect(places()).toEqual([]);
  });

  it("keeps the changes when the panel closes, and warns until nothing is changed", async () => {
    const live = finished();
    {
      await using screen = await live.show({ stepId: "build" });
      await openGiven(screen);
      expect(places()).toEqual([]);
      await button(screen, `Remove: ${theBrief}`).click();
      await expect.poll(places).toEqual([place]);
    }
    await using screen = await live.show({ stepId: "build" });
    expect(places()).toEqual([place]);
    await openGiven(screen);
    await button(screen, `Put back: ${theBrief}`).click();
    await expect.poll(places).toEqual([]);
  });

  it("goes to the new path with the names of the changes, and lands on both paths", async () => {
    const live = finished();
    await using screen = await live.show({ stepId: "build" });
    await openGiven(screen);
    await button(screen, `Edit: ${theBrief}`).click();
    await screen.getByRole("textbox", { name: /^Text given/ }).fill("Build it on the parcel.");
    await button(screen, `Remove: ${thePlan}`).click();
    await button(screen, "Remove: Use Postgres only. No second datastore.").click();
    await button(screen, branch).click();
    const dialog = screen.getByRole("dialog", { name: "Branch from here" });
    const named = dialog.getByRole("region", { name: "What this step is given otherwise" });
    await expect.element(named.getByText("Its text: you changed it")).toBeVisible();
    await expect.element(named.getByText(/handed on: left out$/)).toBeVisible();
    await expect.element(named.getByText("1 note from memory: left out")).toBeVisible();
    const again = dialog.getByRole("region", { name: "Runs again" });
    await expect.element(again.getByText("Build the retry queue")).toBeVisible();
    await dialog.getByRole("textbox").fill("Keep it small.");
    expect(live.asked).toEqual([]);
    await dialog.getByRole("button", { name: "Start the new path" }).click();

    live.begin();
    await expect.element(screen.getByText(started)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Both", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector("aside")).toBeNull();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(places()).toEqual([]);
    expect(live.asked).toEqual([
      {
        runId: "done-run-1",
        stepId: "build",
        kind: "redo",
        note: "Keep it small.",
        by: null,
        changes: [
          { part: "brief", text: "Build it on the parcel." },
          { part: "handOff", stepId: "plan", text: null },
          {
            part: "memory",
            memoryId: "memory-2",
            text: "Use Postgres only. No second datastore.",
          },
        ],
      },
    ]);
  });
});

describe("what cannot be changed", () => {
  it("is what a step on the new path was given, with a mark on what the person changed", async () => {
    const at = { runId: "paths-given-run-2", stepId: "build" };
    await using screen = await liveExample("paths-given").show(at);
    await openGiven(screen);
    await expect.element(screen.getByText("You changed this for this path.")).toBeVisible();
    await expect.poll(() => screen.getByText("You left this out.").elements()).toHaveLength(2);
    await expect.element(screen.getByText("Your change for this path")).toBeVisible();
    expect(
      screen.getByRole("button", { name: /^(Edit|Remove|Branch from here)/ }).elements(),
    ).toEqual([]);
  });

  it("is anything once the work has a second path, and then nothing warns any more", async () => {
    const live = finished();
    await using screen = await live.show({ stepId: "build" });
    await openGiven(screen);
    await button(screen, `Remove: ${theBrief}`).click();
    await expect.poll(places).toEqual([place]);
    live.begin();
    await expect.poll(places).toEqual([]);
    await expect.element(button(screen, `Edit: ${theBrief}`)).not.toBeInTheDocument();
  });

  it("waits while the step is at work, and says so", async () => {
    await using screen = await liveExample("second-round").show({ stepId: "build" });
    await openGiven(screen);
    await expect.element(button(screen, branch)).toBeDisabled();
    await expect.element(screen.getByText(/^This step is still at work\./)).toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "Why it was sent back" }))
      .toBeVisible();
    await aMoment();
    expect(words(screen)).toContain("A new path does this step from its beginning, without this.");
  });
});
