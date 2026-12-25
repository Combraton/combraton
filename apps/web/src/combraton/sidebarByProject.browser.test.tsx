// The sidebar by project, as a person sees and uses it.
import "../index.css";

import { minuteTick } from "@combraton-base/client-runtime/clock";
import { RegistryContext } from "@effect/atom-react";
import * as Effect from "effect/Effect";
import { describe, expect, it, vi } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import Sidebar from "../components/Sidebar";
import { SidebarProvider } from "../components/ui/sidebar";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { threadEnvironment } from "../state/threads";
import { useThreadSelectionStore } from "../threadSelectionStore";
import * as example from "./sidebarExample";

async function open(chats = example.chats, work = example.placedWork) {
  await using stack = new AsyncDisposableStack();
  const registry = example.registryOf(chats, work);
  // What the app reads outside of a component comes from the same state.
  stack.use(vi.spyOn(appAtomRegistry, "get").mockImplementation((atom) => registry.get(atom)));
  stack.use(vi.spyOn(minuteTick, "getSnapshot").mockReturnValue(example.now));
  stack.defer(() => useThreadSelectionStore.getState().clearSelection());
  await page.viewport(900, 1000);
  const screen = stack.use(
    await render(
      <RegistryContext value={registry}>
        <SidebarProvider>
          <div data-app-sidebar className="flex h-[900px] w-64 min-w-0 flex-col bg-sidebar">
            <Sidebar routeReveal={{ observedKey: null, pendingKey: null }} />
          </div>
        </SidebarProvider>
      </RegistryContext>,
    ),
  );
  const app = stack.move();
  return Object.assign(screen, { [Symbol.asyncDispose]: () => app.disposeAsync() });
}

type Screen = Awaited<ReturnType<typeof open>>;

// The names of all rows and headings, from top to bottom.
const order = (screen: Screen) =>
  [...screen.container.querySelectorAll("h2, [data-sidebar-row]")].map((one) =>
    (one.querySelector(".line-clamp-2") ?? one).textContent?.trim(),
  );

const rowOf = (screen: Screen, title: string): Locator =>
  screen.getByRole("button", { name: new RegExp(`^${title}`) });

describe("the sidebar by project", () => {
  it("has what waits on top and only there, then each project with chats and work mixed", async () => {
    await using screen = await open();
    await expect.element(screen.getByText("Waiting for you")).toBeVisible();
    expect(order(screen)).toEqual([
      "Waiting for you",
      "Print two stamps on one label",
      "Which date format do the invoices use?",
      "fernpost",
      "Round the totals of an invoice",
      "parcelbay",
      "Retry failed pickup messages without sending one twice",
      "Why does the label test fail on Mondays?",
      "Make the search of parcels faster",
      "Shorten the readme",
      "Settled0",
    ]);
  });

  it("says on a row its state, how far it is or its agent, and how long ago", async () => {
    await using screen = await open();
    await expect.element(rowOf(screen, "Retry failed")).toBeVisible();
    const said = (title: string) => rowOf(screen, title).element().textContent;
    expect(said("Retry failed")).toMatch(/twicenowWorking·3 of 7 steps$/);
    expect(said("Print two")).toMatch(/12 minNeeds you·2 of 7 steps·fernpost$/);
    expect(said("Why does")).toMatch(/2 hFinished·Codex$/);
    expect(said("Which date")).toMatch(/25 minNeeds you·fernpost$/);
    expect(said("Shorten")).toMatch(/16 DecFinished·Claude Code$/);
  });

  it("does not call an answer that failed or was stopped finished", async () => {
    const ended = (status: "failed" | "interrupted") => {
      const one = example.chat(status, `This one ${status}`, 60);
      return { ...one, latestRun: one.latestRun && { ...one.latestRun, status } };
    };
    await using screen = await open([ended("failed"), ended("interrupted")], []);
    const failed = screen.getByRole("button", { name: /^This one failed.*Failed/ });
    await expect.element(failed).toBeVisible();
    expect(failed.element().textContent).toMatch(/Failed·Claude Code$/);
    const stopped = screen.getByRole("button", { name: /^This one interrupted.*Stopped/ });
    expect(stopped.element().textContent).toMatch(/Stopped·Claude Code$/);
  });

  it("has no heading for what waits when nothing waits", async () => {
    await using screen = await open(example.chats.slice(1), example.placedWork.slice(0, 1));
    await expect.element(rowOf(screen, "Retry failed")).toBeVisible();
    await expect.element(screen.getByText("Waiting for you")).not.toBeInTheDocument();
  });

  it("folds old finished rows behind one button", async () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      example.chat(`chat-${index}`, `Chat number ${index}`, 60 * (index + 1)),
    );
    await using screen = await open(many, []);
    const earlier = screen.getByRole("button", { name: "Earlier (3)" });
    await expect.element(earlier).toHaveAttribute("aria-expanded", "false");
    await expect.element(rowOf(screen, "Chat number 7")).not.toBeInTheDocument();
    await earlier.click();
    await expect.element(rowOf(screen, "Chat number 7")).toBeVisible();
    await expect.element(earlier).toHaveAttribute("aria-expanded", "true");
  });

  it("shows the chats of a workflow on a line under it", async () => {
    await using screen = await open();
    await screen.getByRole("button", { name: /^Chats of Retry/ }).click();
    await expect
      .element(screen.getByRole("button", { name: /Write the change.*Working/ }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: /Find the cause.*Finished/ }))
      .toBeVisible();
  });

  it("finds a workflow by its name", async () => {
    await using screen = await open();
    await userEvent.fill(
      screen.getByRole("combobox", { name: "Search threads" }),
      "parcels faster",
    );
    const found = screen.getByRole("list", { name: "Workflows found" });
    await expect.element(found.getByText("Make the search of parcels faster")).toBeVisible();
  });
});

describe("what a person can do with a row by project", () => {
  // From the keyboard, as a person without a mouse does it.
  async function choose(screen: Screen, title: string, item: string) {
    const row = rowOf(screen, title).element() as HTMLElement;
    row.focus();
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  }

  it.each([
    ["Pin", threadEnvironment.pin],
    ["Settle", threadEnvironment.settle],
    ["Archive", threadEnvironment.archive],
  ] as const)("%s is in the menu of the row", async (item, command) => {
    using run = vi.spyOn(command, "run").mockReturnValue(Effect.succeed({ sequence: 1 }));
    await using screen = await open();
    await choose(screen, "Shorten the readme", item);
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
    expect(run.mock.calls[0]?.[1]).toMatchObject({ input: { threadId: "readme" } });
  });

  it("Rename is in the menu, and F2 does the same", async () => {
    await using screen = await open();
    await choose(screen, "Shorten the readme", "Rename…");
    const field = screen.getByRole("textbox");
    await expect.element(field).toHaveValue("Shorten the readme");
    await userEvent.keyboard("{Escape}");
    await expect.element(field).not.toBeInTheDocument();
    (rowOf(screen, "Shorten the readme").element() as HTMLElement).focus();
    await userEvent.keyboard("{F2}");
    await expect.element(field).toHaveValue("Shorten the readme");
  });

  it("several can be chosen, also across projects, and settled together", async () => {
    using settle = vi
      .spyOn(threadEnvironment.settle, "run")
      .mockReturnValue(Effect.succeed({ sequence: 1 }));
    await using screen = await open();
    const modifier = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
    for (const title of ["Shorten the readme", "Round the totals"])
      await rowOf(screen, title).click({ modifiers: [modifier] });
    expect(useThreadSelectionStore.getState().selectedThreadKeys.size).toBe(2);
    await choose(screen, "Shorten the readme", "Settle (2)");
    await vi.waitFor(() => expect(settle).toHaveBeenCalledTimes(2));
  });
});
