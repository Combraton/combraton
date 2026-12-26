// The memory page and "Save to memory", used with the mouse and the keyboard.
import "../index.css";

import type { MemoryRow } from "@combraton/drawing/views";
import {
  type Calls,
  CallsContext,
  ConnectedContext,
  connectionLost,
  HostContext,
} from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { SaveNote } from "@combraton/web/save-note";
import { type ReactNode, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";

const from = { workId: "done", runId: "done-run-1", stepId: "read", chatId: "chat-read" };
const note: MemoryRow = {
  memoryId: "note-1",
  kind: "decision",
  text: "Round the tax down, never up.",
  by: "codex",
  confirmed: false,
  maybeOutdated: false,
  changedFiles: [],
  files: ["src/tax.ts"],
  savedAt: "2026-12-24T10:00:00.000Z",
  source: from,
  uses: [{ ...from, how: "given", by: "claude", at: "2026-12-24T11:00:00.000Z" }],
};

const show = (screen: ReactNode, calls: Partial<Calls>, go = (_address: string) => undefined) =>
  render(
    <HostContext value={fakeHost(go)}>
      <CallsContext value={{ ...callsOf("memory"), ...calls }}>
        <div className="flex h-[900px] flex-col bg-background text-foreground">{screen}</div>
      </CallsContext>
    </HostContext>,
  );
const memoryPage = <ProjectScreen projectId="fernpost" page="memory" />;

/** A server that keeps notes, as far as the page can tell. */
function server(first: readonly MemoryRow[]) {
  let memories = first;
  const decideMemory = vi.fn<Calls["decideMemory"]>(({ memoryIds, keep }) => {
    memories = memories.flatMap((one) =>
      memoryIds.includes(one.memoryId) ? (keep ? [{ ...one, confirmed: true }] : []) : [one],
    );
    return Promise.resolve({});
  });
  const saveMemory = vi.fn<Calls["saveMemory"]>(({ text }) => {
    memories = memories.map((one) =>
      one.text === text ? { ...one, confirmed: true, maybeOutdated: false, changedFiles: [] } : one,
    );
    return Promise.resolve({ memoryId: "note-1" });
  });
  const changeMemory = vi.fn<Calls["changeMemory"]>(({ memoryId, text }) => {
    memories = memories.map((one) =>
      one.memoryId === memoryId ? { ...one, text, by: "person", confirmed: true } : one,
    );
    return Promise.resolve({ memoryId });
  });
  let isOn = true;
  const turnMemory = vi.fn<Calls["turnMemory"]>(({ on }) => {
    isOn = on;
    return Promise.resolve({});
  });
  const listMemory = () => Promise.resolve({ isOn, memories });
  return { decideMemory, saveMemory, changeMemory, turnMemory, listMemory };
}

describe("the memory page", () => {
  it("says who wrote a note and who used it, and leads to both places", async () => {
    const go = vi.fn<(address: string) => undefined>();
    await using screen = await show(memoryPage, server([note]), go);
    await expect.element(screen.getByText("Written by Codex")).toBeVisible();
    await screen
      .getByRole("button", { name: /^the step “.+” of “/ })
      .first()
      .click();
    expect(go.mock.lastCall?.[0]).toContain("step=read");
    await screen.getByText("Given to an agent once").click();
    await expect.element(screen.getByText("Claude Code was given it")).toBeVisible();
  });

  it("asks again by itself when the connection is back", async () => {
    let answer: Calls["listMemory"] = () => Promise.reject(connectionLost());
    const listMemory = vi.fn<Calls["listMemory"]>((input) => answer(input));
    function Connection() {
      const [isConnected, setConnected] = useState(true);
      return (
        <ConnectedContext value={isConnected}>
          <button onClick={() => setConnected((before) => !before)}>Cable</button>
          {memoryPage}
        </ConnectedContext>
      );
    }
    await using screen = await show(<Connection />, { listMemory });
    const problem = screen.getByText(connectionLost().message);
    await expect.element(problem).toBeVisible();
    const asked = listMemory.mock.calls.length;
    await screen.getByRole("button", { name: "Cable" }).click();
    answer = () => Promise.resolve({ isOn: true, memories: [note] });
    await screen.getByRole("button", { name: "Cable" }).click();
    await expect.element(screen.getByText(note.text)).toBeVisible();
    await expect.element(problem).not.toBeInTheDocument();
    expect(listMemory).toHaveBeenCalledTimes(asked + 1);
  });

  it("confirms a note, and then does not ask again", async () => {
    const calls = server([note]);
    await using screen = await show(memoryPage, calls);
    await screen.getByRole("button", { name: "Confirm" }).click();
    expect(calls.decideMemory).toHaveBeenCalledWith({ memoryIds: ["note-1"], keep: true });
    await expect.element(screen.getByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
    await expect.element(screen.getByText(note.text)).toBeVisible();
  });

  it("shows the person's own words in place of the badge, and can still confirm", async () => {
    const calls = server([{ ...note, quote: "We never round up." }]);
    await using screen = await show(memoryPage, calls);
    await expect.element(screen.getByText("You said: “We never round up.”")).toBeVisible();
    const list = screen.getByRole("list").first();
    await expect.element(list.getByText("Not confirmed")).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Confirm" }).click();
    expect(calls.decideMemory).toHaveBeenCalledWith({ memoryIds: ["note-1"], keep: true });
  });

  it("shows four lines of long words of the person, and all of them after a click", async () => {
    const said = (quote: string) => server([{ ...note, quote }]);
    const long = `Round down. ${"And one more thing about it. ".repeat(50)}`;
    await using screen = await show(memoryPage, said(long));
    const words = screen.getByText(/^You said: “Round down/);
    await expect.element(words).toBeVisible();
    const heightNow = () => words.element().getBoundingClientRect().height;
    const cut = heightNow();
    await screen.getByRole("button", { name: "Show all" }).click();
    const less = screen.getByRole("button", { name: "Show less" });
    await expect.element(less).toHaveAttribute("aria-expanded", "true");
    expect(heightNow()).toBeGreaterThan(cut * 2);
    // With the keyboard, one goes on from the same button.
    (less.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(heightNow).toBe(cut);
    await expect.element(screen.getByRole("button", { name: "Show all" })).toHaveFocus();
    await using short = await show(memoryPage, said("We never round up."));
    await expect.element(short.getByText("You said: “We never round up.”")).toBeVisible();
    await expect.element(short.getByRole("button", { name: "Show all" })).not.toBeInTheDocument();
  });

  it("asks before it drops a note", async () => {
    const calls = server([note]);
    await using screen = await show(memoryPage, calls);
    await screen.getByRole("button", { name: "Drop" }).click();
    expect(calls.decideMemory).not.toHaveBeenCalled();
    await screen.getByRole("button", { name: "Drop the note" }).click();
    expect(calls.decideMemory).toHaveBeenCalledWith({ memoryIds: ["note-1"], keep: false });
    await expect.element(screen.getByText(/^Nothing is kept yet/)).toBeVisible();
  });

  it("names the file that changed, and takes the note as true with its files of now", async () => {
    const old = { ...note, confirmed: true, maybeOutdated: true, changedFiles: ["src/tax.ts"] };
    const calls = server([old]);
    await using screen = await show(memoryPage, calls);
    await expect.element(screen.getByText(/^May be out of date. This file changed/)).toBeVisible();
    await screen.getByRole("button", { name: "Still true" }).click();
    expect(calls.saveMemory).toHaveBeenCalledWith({
      projectId: "fernpost",
      kind: "decision",
      text: note.text,
      files: ["src/tax.ts"],
      chatId: "chat-read",
    });
    await expect.element(screen.getByText(/^May be out of date/)).not.toBeInTheDocument();
  });

  it("puts the person's own words in the place of a note", async () => {
    const calls = server([note]);
    await using screen = await show(memoryPage, calls);
    await screen.getByRole("button", { name: "Change" }).click();
    await screen.getByLabelText("What agents should know").fill("Round every tax down.");
    await screen.getByRole("button", { name: "Save" }).click();
    expect(calls.changeMemory).toHaveBeenCalledWith({
      projectId: "fernpost",
      memoryId: "note-1",
      text: "Round every tax down.",
      files: ["src/tax.ts"],
    });
    await expect.element(screen.getByText("Written by you")).toBeVisible();
  });

  it("turns memory off for the project, says so, and turns it on again", async () => {
    const calls = server([note]);
    await using screen = await show(memoryPage, calls);
    await screen.getByRole("button", { name: "Turn off for agents" }).click();
    expect(calls.turnMemory).toHaveBeenCalledWith({ projectId: "fernpost", on: false });
    await expect.element(screen.getByText(/^Memory is off for this project/)).toBeVisible();
    await screen.getByRole("button", { name: "Turn on" }).click();
    await expect.element(screen.getByText("Agents of this project use its memory.")).toBeVisible();
  });

  it("keeps the notes on screen when it cannot get them again", async () => {
    let isBroken = false;
    const calls = server([note]);
    const listMemory = () =>
      isBroken ? Promise.reject(new Error("No answer.")) : calls.listMemory();
    await using screen = await show(memoryPage, { ...calls, listMemory });
    await expect.element(screen.getByRole("button", { name: "Confirm" })).toBeVisible();
    isBroken = true;
    await screen.getByRole("button", { name: "Confirm" }).click();
    await expect.element(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect.element(screen.getByText(note.text)).toBeVisible();
    isBroken = false;
    await screen.getByRole("button", { name: "Try again" }).click();
    await expect.element(screen.getByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
  });

  it("names an agent that no drawing can use", async () => {
    const [use] = note.uses;
    const uses = use ? [{ ...use, by: "unknown" as const }] : [];
    await using screen = await show(memoryPage, server([{ ...note, by: "unknown", uses }]));
    await expect.element(screen.getByText("Written by another agent")).toBeVisible();
    await screen.getByText("Given to an agent once").click();
    await expect.element(screen.getByText("Another agent was given it")).toBeVisible();
  });

  it("keeps the keyboard on the note, and gives it to the next one after a drop", async () => {
    const second: MemoryRow = { ...note, memoryId: "note-2", text: "Mail is slow." };
    await using screen = await show(memoryPage, server([note, second]));
    const confirm = screen.getByRole("button", { name: "Confirm" }).first();
    await expect.element(confirm).toBeVisible();
    const focused = () => document.activeElement?.textContent ?? "";
    (confirm.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe("LI"));
    expect(focused()).toContain(note.text);
    await userEvent.keyboard("{Tab}{Tab}{Enter}");
    await screen.getByRole("button", { name: "Drop the note" }).click();
    await vi.waitFor(() => expect(focused()).toContain("Mail is slow."));
    expect(document.activeElement?.tagName).toBe("LI");
  });

  it("writes out what hides in a note, and keeps its lines", async () => {
    const hides = { ...note, text: "Round\u202E down.\nAlways.", files: ["a\u202Eb.ts"] };
    await using screen = await show(memoryPage, server([hides]));
    await expect.element(screen.getByText(/^Round<U\+202E> down\.\s+Always\.$/)).toBeVisible();
    await expect.element(screen.getByText("a<U+202E>b.ts")).toBeVisible();
  });

  it("finds a note by its words and by its kind", async () => {
    const other: MemoryRow = { ...note, memoryId: "b", kind: "finding", text: "Mail is slow." };
    await using screen = await show(memoryPage, server([note, other]));
    await screen.getByRole("searchbox").fill("mail");
    await expect.element(screen.getByText(note.text)).not.toBeInTheDocument();
    await screen.getByRole("searchbox").fill("");
    await screen.getByRole("button", { name: "Decisions 1" }).click();
    await expect.element(screen.getByText(note.text)).toBeVisible();
    await expect.element(screen.getByText("Mail is slow.")).not.toBeInTheDocument();
  });
});

describe("saving to the memory", () => {
  it("sends the text, the kind and the files, and says that it is saved", async () => {
    const calls = server([]);
    const dialog = (
      <SaveNote projectId="shop" chatId="chat-1" text="Cash only." onClose={vi.fn()} />
    );
    await using screen = await show(dialog, calls);
    await screen.getByRole("button", { name: "Rejected" }).click();
    await screen.getByLabelText("Files it is about").fill("src/pay.ts\n\n src/pay.ts \nREADME.md");
    await screen.getByRole("button", { name: "Save" }).click();
    expect(calls.saveMemory).toHaveBeenCalledWith({
      projectId: "shop",
      chatId: "chat-1",
      kind: "rejected",
      text: "Cash only.",
      files: ["src/pay.ts", "README.md"],
    });
    await expect.element(screen.getByText("Saved to memory")).toBeVisible();
  });

  it("warns when an agent would not be given all of it, and never sends an empty note", async () => {
    const dialog = <SaveNote projectId="shop" text={"a".repeat(700)} onClose={vi.fn()} />;
    await using screen = await show(dialog, server([]));
    await expect.element(screen.getByText(/^This has 700 characters/)).toBeVisible();
    await screen.getByLabelText("What agents should know").fill("  ");
    await expect.element(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
