// What the person typed for a comment on a line is not lost, whatever happens to the change.
import "../index.css";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { asksBeforeClose, files, patchOf, showChanges } from "./lineCommentsExample";

const words = "Say why this is new.";

async function begun(options?: Parameters<typeof showChanges>[0]) {
  const all = await showChanges(options);
  await all.screen.getByText("new line").click();
  await userEvent.fill(all.screen.getByRole("textbox"), words);
  return all;
}

describe("the words of a comment that is not added yet", () => {
  it("come back with their line when the change was away, and the page asks before it closes", async () => {
    const { screen: shown, change, waiting } = await begun();
    await using screen = shown;
    expect(asksBeforeClose()).toBe(true);
    await change(null);
    await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
    expect(asksBeforeClose()).toBe(true);
    await screen.getByRole("button", { name: "Elsewhere" }).click();
    await change(files);
    const field = screen.getByRole("textbox", { name: /\+2/ });
    await expect.element(field).toHaveValue(words);
    // Nobody asked for it, so it does not take the keyboard away.
    await expect.element(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
    await screen.getByRole("button", { name: "Comment", exact: true }).click();
    await expect.poll(waiting).toEqual([["src/queue.ts", "+2", words]]);
    expect(asksBeforeClose()).toBe(false);
  });

  it("follow their line when the change has moved it", async () => {
    const { screen: shown, change, waiting } = await begun();
    await using screen = shown;
    const later = "@@ -1,2 +1,5 @@\n+zero\n+half\n one\n-old line\n+new line\n+last line\n";
    await change([{ path: "src/queue.ts", how: "changed", patch: patchOf("src/queue.ts", later) }]);
    await expect.element(screen.getByRole("textbox", { name: /\+4/ })).toHaveValue(words);
    await userEvent.click(screen.getByRole("textbox"));
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await expect.poll(waiting).toEqual([["src/queue.ts", "+4", words]]);
  });

  it.each([
    ["the line is gone", files.slice(1)],
    ["nobody can say what is in the change", []],
  ])("stand with their file and line when %s, and can still be added", async (_when, now) => {
    const { screen: shown, change, waiting } = await begun();
    await using screen = shown;
    await change(now);
    const box = screen.getByRole("region", { name: "Your comment on src/queue.ts, line +2" });
    await expect.element(box.getByRole("textbox")).toHaveValue(words);
    await userEvent.fill(box.getByRole("textbox"), `${words} Really.`);
    await box.getByRole("button", { name: "Comment" }).click();
    await expect.element(box).not.toBeInTheDocument();
    expect(waiting()).toEqual([["src/queue.ts", "+2", `${words} Really.`]]);
    expect(asksBeforeClose()).toBe(false);
  });

  it("stay to be read when no message can be sent, until they are thrown away", async () => {
    const { screen: shown, change } = await begun();
    await using screen = shown;
    await change(files, { canSend: false });
    await expect.element(screen.getByText("Only to read")).toBeVisible();
    await expect.element(screen.getByText(/Your comment cannot be sent now\./)).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Comment" })).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Discard" }).click();
    await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
    expect(asksBeforeClose()).toBe(false);
  });

  it("are not overwritten by another comment", async () => {
    const { screen: shown, change, waiting } = await begun();
    await using screen = shown;
    await screen.getByText("a table").click();
    await expect.element(screen.getByRole("textbox")).toHaveValue(words);
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
    await change(files.slice(1));
    await screen.getByText("a table").click();
    await userEvent.fill(screen.getByRole("textbox", { name: /\+1/ }), "Another.");
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await expect.poll(waiting).toEqual([["db/outgoing.sql", "+1", "Another."]]);
    await expect.element(screen.getByRole("textbox")).toHaveValue(words);
    await screen.getByRole("button", { name: "Discard" }).click();
  });
});
