// The top line of a piece of work says where the person is, and leads back to the drawing.
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";

const theDrawing = { name: "The drawing" };

it.each(["steps", "needsYou"] as const)(
  "shows the drawing again when Drawing is pressed on %s",
  async (at) => {
    const live = liveExample("two-paths");
    await using screen = await live.show({ page: at });
    await screen.getByRole("button", { name: "Drawing", exact: true }).click();
    await expect.element(screen.getByRole("group", theDrawing)).toBeVisible();
    await expect.element(screen.getByRole("complementary")).not.toBeInTheDocument();
  },
);

it.each([
  { at: "receipt", name: "Receipt" },
  { at: "compare", name: "Compare" },
] as const)("says $name after the work, whose name leads back", async ({ at, name }) => {
  const live = liveExample("two-paths");
  await using screen = await live.show({ page: at });
  await expect.element(screen.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  const where = screen.getByRole("navigation", { name: "Where you are" });
  expect(where.element().textContent).toMatch(new RegExp(`^.+/.+/${name}$`));
  // The design has the switch only above a chat and a drawing.
  await expect
    .element(screen.getByRole("button", { name: "Drawing", exact: true }))
    .not.toBeInTheDocument();
  // The project before it leads to the page of the project.
  await where.getByRole("button").last().click();
  await expect.element(screen.getByRole("group", theDrawing)).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Drawing", exact: true })).toBeVisible();
});

it("opens the chat of a draft, which says that nothing has run yet", async () => {
  const live = liveExample("draft");
  await using screen = await live.show();
  const chat = screen.getByRole("button", { name: "Chat", exact: true });
  await expect.element(chat).toBeEnabled();
  await chat.click();
  await expect.element(screen.getByRole("heading", { name: "Nothing has run yet" })).toBeVisible();
  await expect
    .element(screen.getByText("The drawing is the plan. Look at it, change it, then press Run."))
    .toBeVisible();
  await expect.element(chat).toHaveAttribute("aria-pressed", "true");
  await screen.getByRole("button", { name: "Open the drawing" }).click();
  await expect.element(screen.getByRole("group", theDrawing)).toBeVisible();
});
