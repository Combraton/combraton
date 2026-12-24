// Starting and changing a drawing in a real browser, on the examples of @combraton/web.
import "../index.css";

import { CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { liveExample } from "./liveExample";

// An example whose server keeps what it is sent, so that the drawing on screen changes.
const changing = (name: string) => {
  const { watchWork } = callsOf(name);
  return liveExample(name, () => ({ watchWork }));
};

describe("starting and changing a drawing", () => {
  it("starts a template from its page with the answers typed in", async () => {
    await page.viewport(1440, 900);
    const sent: unknown[] = [];
    const opened: string[] = [];
    const calls = {
      ...callsOf("templates"),
      createWork: async (input: unknown) => {
        sent.push(input);
        return { workId: "new" };
      },
    };
    const host = {
      ...fakeHost(() => undefined),
      openWork: (workId: string) => opened.push(workId),
    };
    await using screen = await render(
      <HostContext value={host}>
        <CallsContext value={calls}>
          <div className="flex h-[900px] flex-col bg-background text-foreground">
            <ProjectScreen projectId="pickup" page="templates" />
          </div>
        </CallsContext>
      </HostContext>,
    );
    await screen.getByRole("button", { name: "Use Build, then review" }).click();
    const show = screen.getByRole("button", { name: "Show the drawing" });
    await expect.element(show).toBeDisabled();
    await screen.getByRole("textbox", { name: "What should be built?" }).fill("A status page");
    await screen.getByRole("textbox", { name: "Which command proves it?" }).fill("npm test");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => opened).toEqual(["new"]);
    expect(sent).toMatchObject([
      { from: { kind: "template", values: { what: "A status page", proof: "npm test" } } },
    ]);
  });

  it("adds a review step with the keyboard, says so, and takes it back", async () => {
    await using screen = await changing("edit").show();
    const card = screen.getByRole("button", { name: /^Build the retry queue\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const add = screen.getByRole("button", { name: "A review", exact: true });
    await expect.element(add).toBeVisible();
    (add.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const added = screen.getByRole("button", { name: /^Review the change 2\./ });
    await expect.element(added).toBeVisible();
    await expect.element(screen.getByText(/now also does "Review the change 2"/)).toBeVisible();
    await screen.getByRole("button", { name: "Undo" }).first().click();
    await expect.element(added).not.toBeInTheDocument();
    // Undo turned itself off. The keyboard stays in the panel.
    await expect.poll(() => document.activeElement === document.body).toBe(false);
  });

  it("gives the first problem the keyboard and mends what has one safe way", async () => {
    await using screen = await changing("edit-broken").show();
    const first = screen.getByRole("button", { name: "Open the step Build it" }).first();
    await expect.element(first).toHaveFocus();
    const run = screen.getByRole("button", { name: "Run", exact: true });
    await expect.element(run).toBeDisabled();
    const fix = screen.getByRole("button", { name: "Fix it" });
    await expect.poll(() => fix.elements()).toHaveLength(2);
    await fix.first().click();
    await expect.poll(() => fix.elements().length).toBeLessThan(2);
    await expect.element(run).toBeDisabled();
  });

  it("keeps what was typed when the drawing was changed somewhere else", async () => {
    await using screen = await liveExample("edit-refused").show({ stepId: "build" });
    await screen.getByRole("textbox", { name: "Name" }).fill("Build the queue my way");
    const note = screen.getByText("You typed: Build the queue my way").first();
    await expect.element(note).toBeVisible();
    const again = screen.getByRole("button", { name: "Make my change again" }).first();
    await expect.element(again).toBeVisible();
  });
});
