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
    await expect
      .element(screen.getByRole("complementary", { name: "The whole workflow" }))
      .toBeVisible();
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

it.each(["draft", "running", "question", "done"])(
  "leads by “Chat” to the chat of the whole workflow of %s, and to no step",
  async (name) => {
    const opened: string[] = [];
    const host = { openChat: (chatId: string) => void opened.push(chatId) };
    await using screen = await liveExample(name, undefined, { host }).show();
    const chat = screen.getByRole("button", { name: "Chat", exact: true });
    await chat.click();
    await expect.element(chat).toHaveAttribute("aria-pressed", "true");
    await expect
      .element(screen.getByRole("heading", { name: "The whole workflow", exact: true }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("tab", { name: "Chat" }))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(screen.getByRole("textbox", { name: "To the whole workflow" }))
      .toBeInViewport({ ratio: 1 });
    expect(opened).toEqual([]);
    await screen.getByRole("button", { name: "Show the drawing" }).click();
    await expect.element(screen.getByRole("group", theDrawing)).toBeVisible();
  },
);

it("opens the chat of one step from the page of the whole workflow", async () => {
  const opened: string[] = [];
  const host = { openChat: (chatId: string) => void opened.push(chatId) };
  await using screen = await liveExample("done", undefined, { host }).show({ page: "workflow" });
  await screen.getByText(/^The chats of its steps/).click();
  await expect
    .element(screen.getByText(/What you write there goes to that agent alone\.$/))
    .toBeVisible();
  // A question and a check have no chat, so they do not stand here.
  expect(screen.getByRole("button", { name: /^How long to try/ }).elements()).toHaveLength(0);
  // The result names the step too, without its state.
  await screen.getByRole("button", { name: /^Build the retry queue Finished/ }).click();
  expect(opened).toEqual(["done-chat-build"]);
});
