// The form of a step as a person uses it: its small menu and its list of models.
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

/** Presses one entry of the small menu in the head of a step. */
export async function pressInMenu(says: string) {
  await page.getByRole("button", { name: "More for this step" }).click();
  await page.getByRole("menuitem", { name: says, exact: true }).click();
}

/** The name of the open step, in the head of its panel. */
export const nameInHead = (name: string) =>
  page.getByRole("complementary").getByRole("heading", { name, exact: true });

/** The name of the step, while it is a field. */
export const nameField = () => page.getByRole("textbox", { name: "Name", exact: true });

/** Makes a field of the name of the step, and gives it. */
export async function rename() {
  await pressInMenu("Rename");
  await expect.element(nameField()).toHaveFocus();
  return nameField();
}

/** The button that shows the chosen model and opens the list. */
export const modelButton = () => page.getByRole("combobox", { name: "Model", exact: true });

/** The field over the list of models. */
export const modelSearch = () => page.getByRole("combobox", { name: "Search the models" });

/** The names in the list of models, from top to bottom. */
export const modelsShown = () =>
  page
    .getByRole("listbox", { name: "Models" })
    .getByRole("option")
    .elements()
    .map((option) => option.textContent);

/** Opens the list of models, types a part of a name and takes the first one that has it. */
export async function pickModel(typed: string) {
  await modelButton().click();
  await expect.element(modelSearch()).toHaveFocus();
  await userEvent.keyboard(`${typed}{Enter}`);
  await expect.element(modelSearch()).not.toBeInTheDocument();
}
