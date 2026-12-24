// The drawing in a real browser, with the app's own styles, on the examples of @combraton/web.
import "../index.css";

import { CallsContext, HostContext, plainDrawing, type WorkPlace } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { WorkPage } from "@combraton/web/work-page";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";

// One example as the app would show it beside its sidebar, on a window of 1440 by 900.
function Example({ name }: { readonly name: string }) {
  const [place, setPlace] = useState<WorkPlace>(plainDrawing);
  const [host] = useState(() => ({
    ...fakeHost(() => undefined),
    openWork: (_workId: string, next: Partial<WorkPlace> = {}) =>
      setPlace({ ...plainDrawing, ...next }),
  }));
  return (
    <HostContext value={host}>
      <CallsContext value={callsOf(name)}>
        <div className="flex h-[900px] w-[1152px] flex-col bg-background text-foreground">
          <WorkPage workId={name} place={place} />
        </div>
      </CallsContext>
    </HostContext>
  );
}

const show = async (name: string) => {
  await page.viewport(1440, 900);
  return render(<Example name={name} />);
};

describe("the drawing of a piece of work", () => {
  it("fits eight steps on one screen", async () => {
    await using screen = await show("eight-steps");
    await expect.element(screen.getByRole("button", { name: /^Keep the change\./ })).toBeVisible();
    const main = screen.container.querySelector("main");
    await expect.poll(() => (main ? main.scrollHeight - main.clientHeight : null)).toBe(0);
  });

  it("moves between cards with the keyboard and gives it back when a panel closes", async () => {
    await using screen = await show("done");
    const first = screen.getByRole("button", { name: /^Read how sending works\./ });
    const below = screen.getByRole("button", { name: /^Plan the retry rules\./ });
    await expect.element(first).toBeVisible();
    (first.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(below).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const close = screen.getByRole("button", { name: "Close" });
    await expect.element(close).toBeVisible();
    (close.element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(close).not.toBeInTheDocument();
    await expect.element(below).toHaveFocus();
  });

  it("answers the question at its card with the number of the answer", async () => {
    await using screen = await show("question");
    const card = screen.getByRole("button", { name: /^How long to try\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("2");
    await expect.element(screen.getByText("Sent.")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "6 hours" })).toBeDisabled();
  });

  it("asks before the first run how to make a folder ready, with nothing ticked", async () => {
    await using screen = await show("draft");
    const run = screen.getByRole("button", { name: "Run", exact: true });
    await run.click();
    const command = screen.getByRole("textbox", { name: "Command that makes a new copy ready" });
    await expect.element(command).toHaveFocus();
    await expect.element(screen.getByRole("checkbox")).not.toBeChecked();
    await userEvent.keyboard("{Escape}");
    await expect.element(command).not.toBeInTheDocument();
    await expect.element(run).toHaveFocus();
  });

  it("asks before it ends a paused run", async () => {
    await using screen = await show("failed");
    await screen.getByRole("button", { name: "End the run" }).click();
    await expect.element(screen.getByRole("button", { name: "End it" })).toBeVisible();
    await screen.getByRole("button", { name: "Keep it" }).click();
    await expect.element(screen.getByRole("button", { name: "Redo with a note" })).toBeVisible();
  });
});
