// The choice at a message box outlives a reload, also whose place the new drawing takes.
import type { OldDraft } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";

const old: OldDraft = {
  workId: "edit",
  projectId: "fernpost",
  title: "Retry failed pickup messages",
  goal: "Retry them",
  seen: 3,
  from: { kind: "agent", agent: "codex", model: null },
};

let windows = 0;
const seen = new Set<unknown>();

// The module as a window has it that was just opened: another address gives another module.
async function newWindow() {
  windows += 1;
  const address = `${import.meta.url.split("?")[0]}`.replace(".browser.test.tsx", ".ts");
  const { useBox }: typeof import("./startBoxes") = await import(
    /* @vite-ignore */ `${address}?window=${windows}`
  );
  if (seen.has(useBox)) throw new Error("This is the module of the window before.");
  seen.add(useBox);
  return function Box({ name }: { readonly name: string }) {
    const [{ kind, replaces }, change] = useBox(name);
    return (
      <>
        <p>
          {kind} for {replaces === null ? "nothing" : `${replaces.title}, ${replaces.seen}`}
        </p>
        <button type="button" onClick={() => change({ kind: "workflow", replaces: old })}>
          Change the goal
        </button>
        <button type="button" onClick={() => change({ kind: "agent", replaces: null })}>
          One agent
        </button>
      </>
    );
  };
}

describe("the choice at a message box", () => {
  it("is still there after a reload, with the draft whose place is taken", async () => {
    const Before = await newWindow();
    await using first = await render(<Before name="one" />);
    await userEvent.click(first.getByRole("button", { name: "Change the goal" }));
    await first.unmount();
    const After = await newWindow();
    await using second = await render(<After name="one" />);
    await expect
      .element(second.getByText("workflow for Retry failed pickup messages, 3"))
      .toBeVisible();
    await userEvent.click(second.getByRole("button", { name: "One agent" }));
    await second.unmount();
    const Last = await newWindow();
    await using third = await render(<Last name="one" />);
    await expect.element(third.getByText("agent for nothing")).toBeVisible();
  });

  it("is the usual one where something unreadable was kept", async () => {
    sessionStorage.setItem("combraton.start two", '{"replaces":{"seen":"nonsense"}}');
    const Box = await newWindow();
    await using screen = await render(<Box name="two" />);
    await expect.element(screen.getByText("agent for nothing")).toBeVisible();
  });
});
