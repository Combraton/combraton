// "Read the goal" says what the agents would get now, also when the person wrote in the chat since.
import { applyWorkUpdate, type WorkView } from "@combraton/drawing/views";
import { type Calls, CallsContext, HostContext, plainDrawing } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { type PlainChat, PlainChatScreen } from "@combraton/web/plain-chat";
import { WorkPage } from "@combraton/web/work-page";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import "../index.css";
import { render } from "../../test/render";

const inApp = (calls: Calls, children: ReactNode) => (
  <HostContext value={fakeHost(() => undefined)}>
    <CallsContext value={calls}>
      <div className="flex h-[900px] w-[1152px] flex-col bg-background">{children}</div>
    </CallsContext>
  </HostContext>
);

describe("the goal of a drawing that stays open", () => {
  it("is read again when the person wrote in the chat, also while it is on screen", async () => {
    let goal = "Paint it red";
    const calls = callsOf("draft");
    const watchWork = vi.fn<Calls["watchWork"]>((input, onUpdate, onProblem) => {
      let shown: WorkView | null = null;
      return calls.watchWork(
        input,
        (update) => {
          shown = applyWorkUpdate(shown, update);
          if (shown) onUpdate({ type: "whole", work: { ...shown, goal } });
        },
        onProblem,
      );
    });
    // Where "Read the goal" leads in the app.
    const place = { ...plainDrawing, whole: "plan" } as const;
    const at = (news: string) =>
      inApp({ ...calls, watchWork }, <WorkPage workId="draft" place={place} news={news} />);
    await using screen = await render(at("10:00"));
    await screen.getByRole("button", { name: "Read the goal" }).click();
    const plan = screen.getByRole("complementary");
    await expect.element(plan.getByText("Paint it red")).toBeVisible();
    goal = "No, paint it BLUE";
    await screen.rerender(at("10:00"));
    expect(watchWork).toHaveBeenCalledTimes(1);
    await screen.rerender(at("10:02"));
    await expect.element(plan.getByText(goal)).toBeVisible();
    expect(watchWork).toHaveBeenCalledTimes(2);
  });
});

describe("the goal of a normal chat", () => {
  const chat: PlainChat = {
    chatId: "chat-1",
    projectId: "fernpost",
    title: "Its title",
    agent: "codex",
    state: "done",
    createdAt: "2026-12-24T10:00:00.000Z",
    turn: null,
    askedAt: "2026-12-24T10:00:00.000Z",
    files: 2,
    answered: true,
    inProject: true,
    ownFolder: false,
    begun: null,
    lastWorkId: null,
    ranAt: null,
  };
  const open = async (chatGoal: Calls["chatGoal"]) => {
    const screen = await render(
      inApp(
        { ...callsOf("draft"), chatGoal },
        <PlainChatScreen
          chat={chat}
          place={plainDrawing}
          onPlace={() => undefined}
          problem={null}
        />,
      ),
    );
    await screen.getByRole("button", { name: "Read the goal" }).click();
    return screen;
  };

  it("is what the person wrote there, and not its title", async () => {
    const chatGoal = vi.fn(() => Promise.resolve({ goal: "Paint it red\n\nNo, BLUE" }));
    await using screen = await open(chatGoal);
    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByText("Paint it red No, BLUE")).toBeVisible();
    await expect.element(dialog.getByText("Its title")).not.toBeInTheDocument();
    expect(chatGoal).toHaveBeenCalledWith({ chatId: "chat-1" });
  });

  it("says so when the chat cannot be read", async () => {
    await using screen = await open(() => Promise.resolve({ goal: null }));
    const says = "What you asked in the chat could not be read.";
    await expect.element(screen.getByRole("dialog").getByText(says)).toBeVisible();
  });
});
