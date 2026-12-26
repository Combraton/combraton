// A comment on a line of a change, begun and finished without a mouse.
import "../index.css";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { patchOf, showChanges } from "./lineCommentsExample";

async function shownByKeyboard(options?: Parameters<typeof showChanges>[0]) {
  const all = await showChanges(options);
  const lines = all.screen.getByRole("application", { name: "The lines of the change" });
  await expect.element(lines).toBeInTheDocument();
  await expect.element(all.screen.getByText("new line")).toBeVisible();
  (lines.element() as HTMLElement).focus();
  const heard = (words: string) =>
    expect.element(all.screen.getByText(words, { exact: true })).toBeInTheDocument();
  return { ...all, lines, heard };
}

describe("the change, for somebody without a mouse", () => {
  it("is one stop of the Tab key", async () => {
    const { screen: shown, lines } = await shownByKeyboard();
    await using screen = shown;
    await userEvent.tab();
    await expect.element(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect.element(lines).toHaveFocus();
  });

  it("is read line by line through all files", async () => {
    const { screen: shown, heard } = await shownByKeyboard();
    await using _screen = shown;
    await userEvent.keyboard("{ArrowDown}");
    await heard("src/queue.ts, line 1, not changed: one");
    await userEvent.keyboard("{ArrowDown}");
    await heard("src/queue.ts, line 2, removed: old line");
    await userEvent.keyboard("{End}");
    await heard("src/queue.ts, line 3, added: last line");
    await userEvent.keyboard("{ArrowDown}");
    await heard("db/outgoing.sql, line 1, added: a table");
    await userEvent.keyboard("{ArrowUp}{Home}");
    await heard("src/queue.ts, line 1, not changed: one");
  });

  it("takes a comment on several lines, and Escape leads back to them", async () => {
    const { screen: shown, lines, heard, waiting } = await shownByKeyboard();
    await using screen = shown;
    await userEvent.keyboard("{ArrowDown}{Shift>}{ArrowDown}{ArrowDown}{/Shift}");
    await heard("src/queue.ts, 3 lines marked, line 2, added: new line");
    await userEvent.keyboard("{Enter}");
    const field = screen.getByRole("textbox");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(field).not.toBeInTheDocument();
    await expect.element(lines).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(field, "All of it.");
    // Words that were typed are not thrown away by one key.
    await userEvent.keyboard("{Escape}");
    await expect.element(lines).toHaveFocus();
    await expect.element(field).toHaveValue("All of it.");
    await userEvent.keyboard("{Enter}");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await expect.poll(waiting).toEqual([["src/queue.ts", "1 to 2", "All of it."]]);
    await expect.element(lines).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await heard("src/queue.ts, line 3, added: last line");
  });

  it("keeps the marked line in sight in a long file", async () => {
    const rows = Array.from({ length: 200 }, (_, at) => `+new line ${at + 1}\n`).join("");
    const long = {
      path: "src/long.ts",
      how: "added" as const,
      patch: patchOf("src/long.ts", `@@ -0,0 +1,200 @@\n${rows}`),
    };
    const all = await showChanges({ first: [long] });
    await using screen = all.screen;
    const lines = screen.getByRole("application");
    (lines.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowDown}{End}");
    const last = screen.getByText("new line 200", { exact: true });
    await expect.element(last).toBeVisible();
    const box = lines.element().getBoundingClientRect();
    await expect
      .poll(() => last.element().getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(box.bottom + 1);
    await userEvent.keyboard("{Home}");
    // The name of the file stays above the lines.
    const first = screen.getByText("new line 1", { exact: true });
    await expect
      .poll(() => (first.query()?.getBoundingClientRect().top ?? 0) >= box.top + 32)
      .toBe(true);
  });
});
