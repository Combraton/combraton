// What the person changed goes along with a new path, or they are told before the click that it does
// not. In a real browser.
import { expect, it } from "vite-plus/test";

import {
  branch,
  briefField,
  button,
  finished,
  openGiven,
  rewrite,
  theBrief,
  unsentPlace,
} from "./givenPage";
import { aMoment } from "./liveExample";
import { places } from "./unsavedPlaces";

const build = "Build the retry queue";
const review = "Review the change";
const typed = "Build it on the parcel.";
const late = "This work has its new path already. Your changes were not sent.";
const notSent = "Not sent. The new path started without it.";

it("takes the changes along with “Redo this step”, whose form names them", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await rewrite(screen, typed);
  await button(screen, "Redo this step").click();
  const form = screen.getByRole("form", { name: "Redo this step" });
  await expect.element(form.getByText("Its text: you changed it")).toBeVisible();
  await form.getByRole("textbox").fill("Keep it small.");
  await button(form, "Redo this step").click();
  await expect
    .poll(() => live.asked)
    .toEqual([
      {
        runId: "done-run-1",
        stepId: "build",
        kind: "redo",
        note: "Keep it small.",
        by: null,
        changes: [{ part: "brief", text: typed }],
      },
    ]);
  await expect.poll(places).toEqual([]);
});

it("names what does not go along with “Branch from here” and “Branch from a step”", async () => {
  const live = finished();
  const words = `Your changes for “${build}” (its text) do not go along: there is room for only one new path.`;
  {
    await using screen = await live.show({ stepId: "build" });
    await rewrite(screen, typed);
    await button(screen, "Branch from here").click();
    const form = screen.getByRole("form", { name: "Branch from here" });
    await expect.element(form.getByText(words)).toBeVisible();
  }
  await using screen = await live.show({ page: "receipt" });
  await button(screen, "Branch from a step").click();
  const dialog = screen.getByRole("dialog", { name: "Branch from a step" });
  await expect.element(dialog.getByText(words)).toBeVisible();
  live.begin();
  await expect.poll(places).toEqual([]);
});

it("names the changes of another step, and keeps them to read after the start", async () => {
  const live = finished();
  {
    await using screen = await live.show({ stepId: "review" });
    await rewrite(screen, "Look only for speed.");
  }
  await using screen = await live.show({ stepId: "build" });
  await rewrite(screen, typed);
  expect(places().toSorted()).toEqual([unsentPlace(build), unsentPlace(review)]);
  await button(screen, branch).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from here" });
  await expect
    .element(dialog.getByText(new RegExp(`^Your changes for “${review}” \\(its text\\) do not`)))
    .toBeVisible();
  await dialog.getByRole("button", { name: "Start the new path" }).click();
  live.begin();
  await expect.poll(places).toEqual([]);
  expect(live.asked).toHaveLength(1);

  await screen.unmount();
  await using again = await live.show({ runId: "done-run-1", stepId: "review", paths: "both" });
  await openGiven(again);
  await expect.element(again.getByText(notSent)).toBeVisible();
  await expect.element(again.getByText("Look only for speed.")).toBeVisible();
});

it("says in the open question that another window was first, and keeps what was typed", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await rewrite(screen, typed);
  await button(screen, branch).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from here" });
  await dialog.getByRole("textbox").fill("Keep it small.");
  live.begin();
  await expect.element(dialog.getByText(late)).toBeVisible();
  await expect
    .element(dialog.getByRole("button", { name: "Start the new path" }))
    .not.toBeInTheDocument();
  await dialog.getByRole("button", { name: "Back to the step" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.poll(() => document.activeElement?.closest("aside") !== null).toBe(true);
  await expect.element(screen.getByText(notSent)).toBeVisible();
  await expect.element(screen.getByText(typed)).toBeVisible();
  await expect.element(screen.getByText("Keep it small.")).toBeVisible();
  // What the step was truly given stands there too, and nothing can be sent any more.
  await expect
    .element(screen.getByText(/^Build the retry queue to the approved plan/).first())
    .toBeVisible();
  expect(places()).toEqual([]);
  expect(live.asked).toEqual([]);
});

it("keeps the open form of “Redo this step” too, with the note in it", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await button(screen, "Redo this step").click();
  const form = screen.getByRole("form", { name: "Redo this step" });
  await form.getByRole("textbox").fill("Keep it small.");
  live.begin();
  const words = "This work has its new path already. Your note was not sent.";
  await expect.element(form.getByText(words)).toBeVisible();
  await expect.element(form.getByRole("textbox")).toHaveValue("Keep it small.");
  await expect.element(button(form, "Redo this step")).not.toBeInTheDocument();
  await expect.poll(places).toEqual([]);
  await button(form, "Close").click();
  await expect.element(form).not.toBeInTheDocument();
  await expect.element(button(screen, "Compare the two paths")).toHaveFocus();
  expect(live.asked).toEqual([]);
});

it.each(["redo", "branch"] as const)(
  "does not say that the note of a %s was not sent when the path has begun with it",
  async (kind) => {
    const name = kind === "redo" ? "Redo this step" : "Branch from here";
    const from = { runId: "done-run-1", stepId: "build", kind };
    for (const [began, late] of [
      ["Keep it small.", "This work has its new path already."],
      ["Another note.", "This work has its new path already. Your note was not sent."],
    ] as const) {
      const live = finished(() => ({
        branchFrom: () => Promise.reject(new Error("The answer was lost.")),
      }));
      await using screen = await live.show({ stepId: "build" });
      await button(screen, name).click();
      const form = screen.getByRole("form", { name });
      await form.getByRole("textbox").fill("Keep it small.");
      await button(form, name).click();
      await expect.element(button(form, name)).toBeEnabled();
      live.begin({ ...from, note: began });
      await expect.element(form.getByRole("alert").first()).toHaveTextContent(late);
      expect(form.getByRole("alert").first().element().textContent).toBe(late);
      // The button that had the keyboard is gone.
      expect(form.element().contains(document.activeElement)).toBe(true);
      await expect.poll(places).toEqual([]);
    }
  },
);

it("keeps the keyboard in the tab when another window is first while the person types", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await rewrite(screen, typed);
  await expect.element(briefField(screen)).toHaveFocus();
  live.begin();
  await expect.element(screen.getByText(notSent)).toBeVisible();
  const at = document.activeElement;
  expect(at?.contains(screen.getByText(notSent).element())).toBe(true);
  expect(at).not.toBe(document.body);
});

it("keeps what is typed when a new round of the step begins meanwhile", async () => {
  let round = 1;
  const live = finished((base) => ({
    stepDetails: async (input) => ({ ...(await base.stepDetails(input)), round }),
  }));
  await using screen = await live.show({ stepId: "build" });
  await rewrite(screen, typed);
  round = 2;
  live.change((run) => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === "build" ? { ...one, round: 2 } : one)),
  }));
  await expect.element(screen.getByText(/in its latest round/)).toBeVisible();
  await expect.element(briefField(screen)).toHaveValue(typed);
  await expect.element(briefField(screen)).toHaveFocus();
  await button(screen, `Undo the change: ${theBrief}`).click();
  await expect.poll(places).toEqual([]);
});

it("shows a change whose part is gone, with a way to take it back", async () => {
  const note = "Use Postgres only. No second datastore.";
  let isGone = false;
  const live = finished((base) => ({
    stepDetails: async (input) => {
      const now = await base.stepDetails(input);
      return isGone ? { ...now, memoryGiven: [] } : now;
    },
  }));
  await using screen = await live.show({ stepId: "build" });
  await openGiven(screen);
  await button(screen, `Remove: ${note}`).click();
  await expect.poll(places).toEqual([unsentPlace(build)]);
  isGone = true;
  live.change((run) => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === "build" ? { ...one, round: 2 } : one)),
  }));
  const says = "This step was not given it in its latest round, so your change is not sent.";
  await expect.element(screen.getByText(says)).toBeVisible();
  await button(screen, branch).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from here" });
  await expect.element(dialog.getByText(/^Nothing\. You have not changed/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await button(screen, `Put back: ${note}`).click();
  await expect.element(screen.getByText(says)).not.toBeInTheDocument();
  await expect.poll(places).toEqual([]);
});

it("keeps the chosen agent when the question is read again", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await openGiven(screen);
  await button(screen, branch).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from here" });
  const who = dialog.getByRole("combobox", { name: "Who does it this time?" });
  await expect.element(who).toHaveValue("");
  const options = [...(who.element() as HTMLSelectElement).options].map(({ value }) => value);
  const chosen = options[2] ?? "";
  await who.selectOptions(chosen);
  live.change((run) => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === "tests" ? { ...one, proved: false } : one)),
  }));
  await dialog.getByRole("button", { name: "Look again" }).click();
  await aMoment();
  await expect.element(who).toHaveValue(chosen);
  await dialog.getByRole("button", { name: "Start the new path" }).click();
  await expect.poll(() => live.asked).toHaveLength(1);
  expect(live.asked[0]?.by).not.toBeNull();
});

it("starts with only another effort, and is as before when that is taken back", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "review" });
  await openGiven(screen);
  await button(screen, branch).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from here" });
  const effort = dialog.getByRole("combobox", { name: "Effort" });
  await effort.selectOptions("Low");
  await effort.selectOptions("The usual one (Medium)");
  await expect.element(effort).toHaveValue("");
  await effort.selectOptions("High");
  const who = dialog.getByRole("combobox", { name: "Who does it this time?" });
  await expect.element(who).toHaveValue("");
  await dialog.getByRole("button", { name: "Start the new path" }).click();
  await expect
    .poll(() => live.asked.map(({ by }) => by))
    .toEqual([{ agent: "claude", model: null, effort: "high" }]);
});

it("says what stays as it was only for a changed goal and a changed hand-off", async () => {
  const live = finished();
  await using screen = await live.show({ stepId: "build" });
  await openGiven(screen);
  const dialog = screen.getByRole("dialog", { name: "Branch from here" });
  const goal = dialog.getByText("The other steps still have the goal as it was.");
  const handOff = dialog.getByText(
    "If “Plan the retry rules” runs again on the new path, this step gets its new result.",
  );
  const look = async () => {
    await button(screen, branch).click();
    await expect.element(dialog.getByRole("region", { name: "Runs again" })).toBeVisible();
  };
  const close = () => dialog.getByRole("button", { name: "Cancel" }).click();
  await button(screen, `Remove: ${theBrief}`).click();
  await look();
  await expect.element(goal).not.toBeInTheDocument();
  await expect.element(handOff).not.toBeInTheDocument();
  await close();
  await button(screen, `Put back: ${theBrief}`).click();
  await button(screen, "Remove: Your goal").click();
  await button(screen, "Remove: Retry rules, from Plan the retry rules").click();
  await look();
  await expect.element(goal).toBeVisible();
  await expect.element(handOff).toBeVisible();
  await close();
  live.begin();
  await expect.poll(places).toEqual([]);
  await expect.element(briefField(screen)).not.toBeInTheDocument();
});
