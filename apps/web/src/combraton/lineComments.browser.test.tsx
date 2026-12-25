// Comments on the lines that a step changed, which go with the next message to its agent.
import "../index.css";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import { RegistryContext } from "@effect/atom-react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { useComposerDraftStore } from "../composerDraftStore";
import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import LineComments from "./LineComments";
import { aMoment, liveExample } from "./liveExample";
import { registryWith } from "./sidebarExample";

const here = EnvironmentId.make("here");
const threadId = ThreadId.make("chat-build");
const threadRef = scopeThreadRef(here, threadId);
const patchOf = (path: string, lines: string) =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${lines}`;
const files = [
  {
    path: "src/queue.ts",
    patch: patchOf("src/queue.ts", "@@ -1,2 +1,3 @@\n one\n-old line\n+new line\n+last line\n"),
  },
  { path: "db/outgoing.sql", patch: patchOf("db/outgoing.sql", "@@ -0,0 +1 @@\n+a table\n") },
  // Git says of such a file only that it is there.
  {
    path: "empty.txt",
    patch: "diff --git a/empty.txt b/empty.txt\nnew file mode 100644\nindex 0000000..e69de29\n",
  },
];

/** What the next message to the agent brings along. */
const waiting = () =>
  (useComposerDraftStore.getState().getComposerDraft(threadRef)?.reviewComments ?? []).map(
    ({ filePath, rangeLabel, text }) => [filePath, rangeLabel, text],
  );

function show({ isThere = true } = {}) {
  useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
  const opened: string[] = [];
  const thread = makeThreadFixture({ environmentId: here, id: threadId });
  const registry = registryWith((seed) => [
    seed(environmentThreadShells.threadShellAtom(threadRef), isThere ? thread : null),
  ]);
  const screen = render(
    <RegistryContext value={registry}>
      <div className="flex h-[600px] w-[540px] flex-col">
        <LineComments
          environmentId={here}
          chatId={threadId}
          files={files}
          onChat={() => opened.push("chat")}
        >
          <p>Only to read</p>
        </LineComments>
      </div>
    </RegistryContext>,
  );
  return { screen, opened };
}

describe("a click on a line of a change", () => {
  it("opens a field, and the comments wait together in the message to the agent", async () => {
    const { screen: shown, opened } = show();
    await using screen = await shown;
    await expect
      .element(screen.getByText("Click a line to comment on it. Comments are sent together."))
      .toBeVisible();
    await screen.getByText("new line").click();
    const field = screen.getByRole("textbox");
    await expect.element(field).toHaveFocus();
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
    await using screen = await show().screen;
    await screen.getByText("a table").click();
    await userEvent.fill(screen.getByRole("textbox"), "Never mind.");
    await screen.getByRole("button", { name: "Cancel" }).click();
    await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
    expect(waiting()).toEqual([]);
  });

  it("does not happen when the person marks words to copy them", async () => {
    await using screen = await show().screen;
    const line = screen.getByText("last line");
    await userEvent.dragAndDrop(line, line, {
      sourcePosition: { x: 24, y: 8 },
      targetPosition: { x: 58, y: 8 },
    });
    await aMoment();
    await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
  });
});

it("names a file that has no lines too", async () => {
  await using screen = await show().screen;
  await expect.element(screen.getByText("empty.txt").first()).toBeInTheDocument();
});

it("offers no comment when the chat is gone", async () => {
  await using screen = await show({ isThere: false }).screen;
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
