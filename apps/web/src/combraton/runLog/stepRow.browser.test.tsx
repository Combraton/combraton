// The row with the steps of a workflow: over the page of one chat, and over the log of all steps.
import "../../index.css";

import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import { CallsContext, HostContext, StepRowOfChat } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { rows } from "@combraton/web/examples/works.ts";
import { page as browser, userEvent } from "vite-plus/test/browser";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { callsFor } from "../calls";
import { ChatPageHead } from "../ChatPageHead";
import { logPage } from "./fixtures/logPage";

const rowOf = "The steps of this work";
const list = { name: "Which step to look at" };

/** The row over a chat, with where its clicks lead. */
async function overChat(name: string, chatId: string, width = 1100) {
  await browser.viewport(Math.max(width, 360), 800);
  const went: unknown[] = [];
  const host = {
    ...fakeHost(() => undefined),
    openChat: (id: string) => void went.push(id),
    openWork: (workId: string, place = {}) => void went.push({ workId, ...place }),
  };
  const screen = await render(
    <HostContext value={host}>
      <CallsContext value={callsOf(name)}>
        <div style={{ width }}>
          <StepRowOfChat workId={name} chatId={chatId} />
        </div>
      </CallsContext>
    </HostContext>,
  );
  return { screen, went };
}

describe("over the page of a chat", () => {
  it("says which step it is, and leads back to it in the drawing", async () => {
    const { screen, went } = await overChat("done", "done-chat-build");
    await using _ = screen;
    await expect.element(screen.getByText("Step 5 of 7")).toBeVisible();
    await screen.getByRole("button", { name: "Back to the drawing" }).click();
    await screen.getByRole("button", { name: "See the receipt" }).click();
    const place = { workId: "done", runId: "done-run-1" };
    expect(went).toEqual([
      { ...place, stepId: "build" },
      { ...place, page: "receipt" },
    ]);
  });

  it("opens the chat of another step, or its place in the drawing when it has none", async () => {
    const { screen, went } = await overChat("done", "done-chat-build");
    await using _ = screen;
    const steps = screen.getByRole("combobox", list);
    await userEvent.selectOptions(steps, "Plan the retry rules · Claude");
    await userEvent.selectOptions(steps, "Notification tests · check, no chat");
    await userEvent.selectOptions(steps, "All steps");
    const place = { workId: "done", runId: "done-run-1" };
    expect(went).toEqual([
      "done-chat-plan",
      { ...place, stepId: "tests" },
      { ...place, page: "steps" },
    ]);
  });

  it("offers no receipt while the run goes on", async () => {
    const { screen } = await overChat("running", "running-chat-read");
    await using _ = screen;
    await expect.element(screen.getByRole("combobox", list)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "See the receipt" }))
      .not.toBeInTheDocument();
  });

  it("keeps everything in view on a small phone", async () => {
    const { screen } = await overChat("done", "done-chat-build", 360);
    await using _ = screen;
    const row = screen.getByRole("group", { name: rowOf });
    await expect.element(row).toBeVisible();
    expect(row.element().scrollWidth).toBeLessThanOrEqual(360);
  });
});

describe("the page of a chat in the app", () => {
  const environmentId = EnvironmentId.make("with-rows");
  const all = { show: "everything", query: "", asked: 0 } as const;
  const headOf = (chatId: string) => (
    <ChatPageHead
      threadRef={{ environmentId, threadId: ThreadId.make(chatId) }}
      filter={all}
      onFilter={() => undefined}
    />
  );

  it("has the row, also for a chat of an earlier path, and not for a chat of no step", async () => {
    // Only the newest path of a piece of work names its chats in the list of all work.
    const ofEarlierPath = rows
      .filter(({ workId }) => workId === "done")
      .map((row) => ({ ...row, chats: [] }));
    Object.assign(callsFor(environmentId), callsOf("done"), {
      watchAllWork: (_input: object, onUpdate: (update: object) => void) => {
        onUpdate({ type: "whole", rows: ofEarlierPath });
        return () => undefined;
      },
    });
    await using screen = await render(headOf("done-chat-build"));
    await expect.element(screen.getByText("Step 5 of 7")).toBeVisible();
    await screen.rerender(headOf("no-chat-of-a-step"));
    await expect.element(screen.getByRole("group", { name: rowOf })).not.toBeInTheDocument();
  });
});

describe("over the log of all steps", () => {
  it("opens the chat of a step on its own page", async () => {
    const opened: string[] = [];
    const host = { openChat: (chatId: string) => void opened.push(chatId) };
    await using screen = await logPage("done", { host }).show({ page: "steps" });
    await expect.element(screen.getByText("7 steps")).toBeVisible();
    await userEvent.selectOptions(
      screen.getByRole("combobox", list),
      "Build the retry queue · Codex",
    );
    expect(opened).toEqual(["done-chat-build"]);
  });

  it("goes back to the drawing", async () => {
    await using screen = await logPage("done").show({ page: "steps" });
    await screen.getByRole("button", { name: "Back to the drawing" }).click();
    await expect.element(screen.getByRole("group", { name: rowOf })).not.toBeInTheDocument();
  });
});
