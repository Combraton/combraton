// A person chooses how hard the agent of a step thinks: on its card, and when it is done again.
import "../index.css";

import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { button as buttonIn, finished } from "./givenPage";
import { pickModel } from "./stepForm";
import { button, openTemplates } from "./templatesExample";

const effort = () => page.getByRole("combobox", { name: "Effort" });
const agent = () => page.getByRole("combobox", { name: "Agent" });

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
    expect(names).toEqual(["Medium (usual)", "Low", "Medium", "High"]);
    await effort().selectOptions("High");
    expect(await save(place)).toMatchObject({ agent: "claude", effort: "high" });
  });

  it("stays with another model that offers it, and says nothing", async () => {
    await using place = await openCard();
    await effort().selectOptions("High");
    await pickModel("opus 5.6");
    await expect.element(effort()).toHaveValue("high");
    await expect.element(page.getByText(/does not offer the effort/)).not.toBeInTheDocument();
    expect(await save(place)).toMatchObject({ model: "claude-opus-5-6", effort: "high" });
  });

  it("goes with an agent whose efforts nobody knows, says so, and comes back with Undo", async () => {
    await using place = await openCard();
    await effort().selectOptions("High");
    await agent().selectOptions("Codex");
    const lost = page.getByText(/^Codex does not say which efforts it has\./);
    await expect.element(lost).toBeVisible();
    await expect.element(effort()).toBeDisabled();
    await expect.element(effort()).toHaveDisplayValue("Not offered");
    await button("Undo").first().click();
    await expect.element(effort()).toHaveValue("high");
    await expect.element(lost).not.toBeInTheDocument();
    await agent().selectOptions("Codex");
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
    await again.selectOptions("Medium (usual)");
    await buttonIn(form, "Redo this step").click();
    await expect.poll(() => live.asked.map(({ by }) => by)).toEqual([null]);
  });
});
