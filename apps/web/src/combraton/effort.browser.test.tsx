// A person chooses how hard the agent of a step thinks: on its card, and when it is done again.
import "../index.css";

import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { button as buttonIn, finished } from "./givenPage";
import { button, openTemplates } from "./templatesExample";

const effort = () => page.getByRole("combobox", { name: "Effort" });
const model = () => page.getByRole("combobox", { name: "Model" });
const unknown = "Codex does not say which efforts this model has. It works with its usual one.";

describe("the effort on the card of a step", () => {
  const openCard = () => openTemplates("templates", "build-then-review&step=build");
  type Place = Awaited<ReturnType<typeof openCard>>;
  const save = async (place: Place) => {
    await button("Save template").click();
    await expect.poll(() => place.saved.length).toBe(1);
    return place.saved[0]!.workflow.steps.find(({ id }) => id === "build")!;
  };

  it("is one of the levels of the model, also of the usual one, and is saved", async () => {
    await using place = await openCard();
    await expect.element(effort()).toHaveValue("");
    const names = [...(effort().element() as HTMLSelectElement).options].map(({ text }) => text);
    expect(names).toEqual(["The usual one (Medium)", "Low", "Medium", "High"]);
    await effort().selectOptions("High");
    expect(await save(place)).toMatchObject({ agent: "claude", effort: "high" });
  });

  it("goes away with another model, and is not in a drawing where nobody chose one", async () => {
    await using place = await openCard();
    await effort().selectOptions("High");
    await expect.element(effort()).toHaveValue("high");
    await model().selectOptions("Opus 5.6");
    await expect.element(effort()).toHaveValue("");
    const saved = await save(place);
    expect(saved).toMatchObject({ model: "claude-opus-5-6" });
    expect(saved).not.toHaveProperty("effort");
  });

  it("gives no choice and says why when nobody knows the levels", async () => {
    await using place = await openCard();
    await effort().selectOptions("High");
    await button("Codex").first().click();
    await expect.element(page.getByText(unknown)).toBeVisible();
    await expect.element(effort()).not.toBeInTheDocument();
    expect(await save(place)).not.toHaveProperty("effort");
  });
});

describe("the effort when a step is done again", () => {
  it("can be the only thing that is different", async () => {
    const live = finished();
    await using screen = await live.show({ stepId: "review" });
    await buttonIn(screen, "Redo this step").click();
    const form = screen.getByRole("form", { name: "Redo this step" });
    await form.getByRole("combobox", { name: "Effort" }).selectOptions("High");
    const who = form.getByRole("combobox", { name: "Who does it this time?" });
    await expect.element(who).toHaveValue("");
    await buttonIn(form, "Redo this step").click();
    await expect
      .poll(() => live.asked.map(({ by }) => by))
      .toEqual([{ agent: "claude", model: null, effort: "high" }]);
  });

  it("is as before when the person takes their choice back", async () => {
    const live = finished();
    await using screen = await live.show({ stepId: "review" });
    await buttonIn(screen, "Redo this step").click();
    const form = screen.getByRole("form", { name: "Redo this step" });
    const again = form.getByRole("combobox", { name: "Effort" });
    await again.selectOptions("High");
    await again.selectOptions("The usual one (Medium)");
    await buttonIn(form, "Redo this step").click();
    await expect.poll(() => live.asked.map(({ by }) => by)).toEqual([null]);
  });
});
