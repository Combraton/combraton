// Comments on the lines that a step changed, which go with the next message to its agent.
import "../index.css";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { files, patchOf, showChanges } from "./lineCommentsExample";
import { aMoment, liveExample } from "./liveExample";

describe("a click on a line of a change", () => {
  it("opens a field, and the comments wait together in the message to the agent", async () => {
    const { screen: shown, opened, waiting } = await showChanges();
    await using screen = shown;
    await expect
      .element(
        screen.getByText(
          "Click a line, or press Enter on it, to comment. Comments are sent together.",
        ),
      )
      .toBeVisible();
    await screen.getByText("new line").click();
    const field = screen.getByRole("textbox");
    await expect.element(field).toHaveFocus();
    await expect.element(screen.getByText(/^(⌘|Ctrl) \+ Enter to add the comment$/)).toBeVisible();
    await userEvent.fill(field, "Say why.");
    await screen.getByRole("button", { name: "Comment", exact: true }).click();
    await expect.poll(waiting).toEqual([["src/queue.ts", "+2", "Say why."]]);
    await expect.element(screen.getByText("Say why.")).toBeVisible();
    await expect.element(screen.getByText("1 comment waits in your message.")).toBeVisible();
    await screen.getByText("old line").click();
    await userEvent.fill(screen.getByRole("textbox"), "Keep this one.");
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await expect.poll(waiting).toHaveLength(2);
    await expect.element(screen.getByText("2 comments wait in your message.")).toBeVisible();
    await screen.getByRole("button", { name: "Go to the message" }).click();
    expect(opened).toEqual(["chat"]);
  });

  it("leaves nothing behind when the person cancels", async () => {
    const { screen: shown, waiting } = await showChanges();
    await using screen = shown;
    await screen.getByText("a table").click();
    await userEvent.fill(screen.getByRole("textbox"), "Never mind.");
    await screen.getByRole("button", { name: "Cancel" }).click();
    await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
    expect(waiting()).toEqual([]);
  });

  it("does not happen when the person marks words to copy them", async () => {
    await using screen = (await showChanges()).screen;
    const line = screen.getByText("last line");
    await userEvent.dragAndDrop(line, line, {
      sourcePosition: { x: 24, y: 8 },
      targetPosition: { x: 58, y: 8 },
    });
    await aMoment();
    await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
  });

  // The numbers stand at the left of the words.
  it.each([
    ["words", 30],
    ["numbers", -30],
  ])("opens the field for all the lines of a drag over the %s", async (_which, x) => {
    const { screen: shown, waiting } = await showChanges();
    await using screen = shown;
    await userEvent.dragAndDrop(screen.getByText("one"), screen.getByText("new line"), {
      sourcePosition: { x, y: 8 },
      targetPosition: { x, y: 8 },
      force: true,
    });
    await userEvent.fill(screen.getByRole("textbox"), "All of it.");
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await expect.poll(waiting).toEqual([["src/queue.ts", "1 to 2", "All of it."]]);
  });
});

describe("the files of a change", () => {
  it("each have a heading that says what happened to them", async () => {
    await using screen = (await showChanges()).screen;
    for (const name of ["src/queue.ts, changed", "db/outgoing.sql, added", "empty.txt, added"]) {
      await expect.element(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
  });

  it("stand in a list with their numbers, and a click goes to one", async () => {
    const lines = Array.from({ length: 60 }, (_, at) => `+row ${at}\n`).join("");
    const long = {
      path: "src/long.ts",
      how: "added" as const,
      patch: patchOf("src/long.ts", `@@ -0,0 +1,60 @@\n${lines}`),
    };
    await using screen = (await showChanges({ first: [long, ...files] })).screen;
    const list = screen.getByRole("list", { name: "Changed files" });
    const first = list.getByRole("button", { name: "src/long.ts +60 −0" });
    const queue = list.getByRole("button", { name: "src/queue.ts +2 −1" });
    await expect.element(first).toHaveAttribute("aria-current", "true");
    await expect.element(list.getByText("Its lines cannot be shown.")).toBeInTheDocument();
    await queue.click();
    await expect.element(queue).toHaveAttribute("aria-current", "true");
    await expect.element(first).not.toHaveAttribute("aria-current");
    await expect.element(screen.getByText("new line")).toBeVisible();
    // Five lines, and the rest scrolls.
    const box = list.element();
    expect(box.clientHeight).toBeLessThanOrEqual(5 * 28);
  });

  it("have no list when there is only one", async () => {
    await using screen = (await showChanges({ first: files.slice(0, 1) })).screen;
    await expect.element(screen.getByText("new line")).toBeVisible();
    await expect.element(screen.getByRole("list")).not.toBeInTheDocument();
  });

  it("grow with the letters", async () => {
    const root = document.documentElement;
    const sizes = async () => {
      await using screen = (await showChanges()).screen;
      const line = screen.getByText("new line");
      await expect.element(line).toBeVisible();
      const title = screen.getByText("src/queue.ts").last();
      return [line, title].map((one) => one.element().getBoundingClientRect().height);
    };
    const usual = await sizes();
    root.style.setProperty("font-size", "200%", "important");
    try {
      const large = await sizes();
      for (const [at, height] of usual.entries()) {
        expect((large[at] ?? 0) / height).toBeCloseTo(2, 0);
      }
    } finally {
      root.style.removeProperty("font-size");
    }
  });
});

it("offers no comment when the chat is gone", async () => {
  await using screen = (await showChanges({ isThere: false })).screen;
  await expect.element(screen.getByText("Only to read")).toBeVisible();
  await expect.element(screen.getByText(/Click a line/)).not.toBeInTheDocument();
});

describe("the tab Changes", () => {
  const place = /takes comments for/;
  const open = async (name: string, at: { stepId: string; runId?: string }) => {
    const screen = await liveExample(name).show(at);
    await screen.getByRole("button", { name: /^Changes/ }).click();
    await expect
      .element(screen.getByRole("heading", { name: "src/notify/send.ts, changed" }))
      .toBeVisible();
    return screen;
  };

  it("takes comments for the agent of the step, and leads to its chat", async () => {
    await using screen = await open("agent-failed", { stepId: "build" });
    await expect.element(screen.getByText(place)).toBeVisible();
    await screen.getByRole("button", { name: "Go to the message" }).click();
    await expect.element(screen.getByText(/The app shows its own chat here/)).toBeVisible();
  });

  it.each([
    ["whose folder was removed", "folder-removed", { stepId: "build" }],
    ["that was taken over from the first path", "two-paths", { stepId: "plan" }],
  ])("only shows the change of a step %s", async (_which, name, at) => {
    await using screen = await open(name, at);
    await expect.element(screen.getByText(place)).not.toBeInTheDocument();
  });
});
