// The mark of a note that the person has just added on the memory page.
import "../index.css";

import type { MemoryRow } from "@combraton/drawing/views";
import { type Calls, CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";

const note = (memoryId: string, text: string): MemoryRow => ({
  memoryId,
  kind: "decision",
  text,
  by: "person",
  confirmed: true,
  maybeOutdated: false,
  changedFiles: [],
  files: [],
  savedAt: "2026-12-24T10:00:00.000Z",
  source: { workId: null, runId: null, stepId: null, chatId: null },
  uses: [],
});

it("marks the note that was just added, and no other", async () => {
  let memories: readonly MemoryRow[] = [note("a", "Cash only.")];
  // As the server does it: the same text again is the same note.
  const saveMemory: Calls["saveMemory"] = ({ text }) => {
    const same = memories.find((one) => one.text === text);
    if (!same) memories = [note("b", text), ...memories];
    return Promise.resolve({ memoryId: same?.memoryId ?? "b" });
  };
  const listMemory = () => Promise.resolve({ isOn: true, memories });
  await using screen = await render(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={{ ...callsOf("memory"), saveMemory, listMemory }}>
        <ProjectScreen projectId="fernpost" page="memory" />
      </CallsContext>
    </HostContext>,
  );
  const add = async (text: string) => {
    await screen.getByRole("button", { name: "Add a note" }).click();
    await screen.getByLabelText("What agents should know").fill(text);
    await screen.getByRole("button", { name: "Save" }).click();
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
  };
  await add("Cash only.");
  expect(screen.getByText("new", { exact: true }).elements()).toHaveLength(0);
  await add("Round down.");
  await expect.element(screen.getByText("new", { exact: true })).toBeVisible();
  const marked = screen.getByText("new", { exact: true }).element().closest("li");
  expect(marked?.textContent).toContain("Round down.");
  expect(screen.getByText("new", { exact: true }).elements()).toHaveLength(1);
});
