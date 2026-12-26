// The choice at a message box lives as long as its words, also whose place the new drawing takes.
import { parseScopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { OldDraft } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { useComposerDraftStore } from "../composerDraftStore";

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

// Types into the message box, as the app keeps it.
const type = (box: string, words: string) =>
  useComposerDraftStore.getState().setPrompt(parseScopedThreadKey(box)!, words);

const isKept = (box: string) =>
  Object.keys({ ...localStorage }).some(
    (key) => key.startsWith("combraton.start") && key.includes(box),
  );

const chosen = "workflow for Retry failed pickup messages, 3";

describe("the choice at a message box", () => {
  it("is there after the app was closed, with the draft whose place is taken", async () => {
    type("here:one", "Retry them");
    const Before = await newWindow();
    await using first = await render(<Before name="here:one" />);
    await userEvent.click(first.getByRole("button", { name: "Change the goal" }));
    await first.unmount();
    // What only this tab has is gone then.
    sessionStorage.clear();
    const After = await newWindow();
    await using second = await render(<After name="here:one" />);
    await expect.element(second.getByText(chosen)).toBeVisible();
    await userEvent.click(second.getByRole("button", { name: "One agent" }));
    await second.unmount();
    const Last = await newWindow();
    await using third = await render(<Last name="here:one" />);
    await expect.element(third.getByText("agent for nothing")).toBeVisible();
    expect(isKept("here:one")).toBe(false);
  });

  it("goes with the words of its box, and comes with new ones while the page is open", async () => {
    type("here:two", "Retry them");
    type("here:three", "Retry them");
    const Before = await newWindow();
    await using first = await render(<Before name="here:two" />);
    await userEvent.click(first.getByRole("button", { name: "Change the goal" }));
    expect(isKept("here:two")).toBe(true);
    type("here:two", "");
    expect(isKept("here:two")).toBe(false);
    await expect.element(first.getByText(chosen)).toBeVisible();
    type("here:two", "Another goal");
    expect(isKept("here:two")).toBe(true);
    await first.unmount();
    // The words went while no window looked.
    localStorage.setItem("combraton.start here:three", '{"replaces":null}');
    type("here:three", "");
    const After = await newWindow();
    await using second = await render(<After name="here:three" />);
    await expect.element(second.getByText("agent for nothing")).toBeVisible();
    expect(isKept("here:three")).toBe(false);
  });

  it("is the usual one where something unreadable was kept", async () => {
    type("here:four", "Retry them");
    localStorage.setItem("combraton.start here:four", '{"replaces":{"seen":"nonsense"}}');
    const Box = await newWindow();
    await using screen = await render(<Box name="here:four" />);
    await expect.element(screen.getByText("agent for nothing")).toBeVisible();
  });
});
