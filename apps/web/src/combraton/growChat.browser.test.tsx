// The drawing of a normal chat: the first step that is added makes a piece of work out of the chat.
import type { CallInput } from "@combraton/drawing/views";
import { CallError } from "@combraton/drawing/views";
import {
  type Calls,
  CallsContext,
  type Host,
  HostContext,
  plainDrawing,
  type WorkPlace,
} from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { type PlainChat, PlainChatScreen } from "@combraton/web/plain-chat";
import { WorkPage } from "@combraton/web/work-page";
import { StrictMode, useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "../index.css";
import { render } from "../../test/render";
import { card, ground, keptSteps, opener, pointerOn } from "./drawnExample";
import { aMoment } from "./liveExample";

const chat: PlainChat = {
  chatId: "chat-1",
  projectId: "fernpost",
  title: "Show when each message was last tried",
  agent: "codex",
  state: "done",
  startedAt: "2026-12-24T10:00:00.000Z",
  answered: true,
  inProject: true,
  ownFolder: false,
  draftWorkId: null,
};

type Made = CallInput<"createWork">;

function Screen({ calls, host, chat }: { calls: Calls; host: Host; chat: PlainChat }) {
  const [place, setPlace] = useState<WorkPlace>({ ...plainDrawing, stepId: "chat" });
  const [made, setMade] = useState<string | null>(null);
  const openWork: Host["openWork"] = (workId, next) => {
    host.openWork(workId, next);
    // Only an example has a page of its own.
    if (workId !== "edit") return;
    setMade(workId);
    setPlace({ ...plainDrawing, ...next });
  };
  return (
    <HostContext value={{ ...host, openWork }}>
      <CallsContext value={calls}>
        <div className="flex h-[900px] w-[1152px] flex-col bg-background text-foreground">
          {made ? (
            <WorkPage workId={made} place={place} />
          ) : (
            <PlainChatScreen
              chat={chat}
              place={place}
              onPlace={(next) => setPlace({ ...plainDrawing, ...next })}
              problem={null}
            />
          )}
        </div>
      </CallsContext>
    </HostContext>
  );
}

async function show(more: Partial<PlainChat> = {}, createWork?: Calls["createWork"]) {
  await page.viewport(1440, 900);
  localStorage.clear();
  const made: Made[] = [];
  const opened: [string, string | null][] = [];
  const host: Host = {
    ...fakeHost(() => undefined),
    openWork: (workId, place) => void opened.push([workId, place?.stepId ?? null]),
  };
  const calls: Calls = {
    ...callsOf("edit"),
    createWork:
      createWork ??
      ((input) => {
        made.push(input);
        return Promise.resolve({ workId: "new-work" });
      }),
  };
  const screen = await render(
    <StrictMode>
      <Screen {...{ calls, host }} chat={{ ...chat, ...more }} />
    </StrictMode>,
  );
  const add = (name: string) => screen.getByRole("button", { name, exact: true });
  return Object.assign(screen, { made, opened, add });
}

/** What the first piece of work that was made holds after its chat. */
const drawnIn = ([made]: readonly Made[]) => {
  if (made?.from.kind !== "workflow") throw new Error("No drawing was made.");
  const [first, ...added] = made.from.workflow.steps;
  return { first, added, loops: made.from.workflow.loops };
};

describe("the drawing of a normal chat at rest", () => {
  it("says what can come next, and makes a piece of work with a review loop", async () => {
    await using screen = await show();
    await expect.element(screen.getByText("One step, finished")).toBeVisible();
    await expect
      .element(screen.getByText("Add a review, a check or another agent", { exact: true }))
      .toBeVisible();
    await screen.add("Add a review loop").click();
    await expect.poll(() => screen.opened).toEqual([["new-work", "review"]]);
    expect(screen.made).toMatchObject([{ projectId: "fernpost", goal: "", chatId: "chat-1" }]);
    const { first, added, loops } = drawnIn(screen.made);
    expect(first).toMatchObject({ id: "chat", name: chat.title, agent: "codex" });
    expect(added).toMatchObject([{ kind: "review", agent: "claude", after: ["chat"] }]);
    expect(loops).toEqual([{ from: "review", backTo: "chat", max: 2 }]);
  });

  it.each([
    ["a", "agent"],
    ["l", "review"],
    ["k", "check"],
  ])("does the same with the key %s", async (key, kind) => {
    await using screen = await show();
    opener("chat").focus();
    await userEvent.keyboard(key.repeat(2));
    await expect.poll(() => screen.opened).toEqual([["new-work", kind]]);
    await aMoment();
    expect(screen.made).toHaveLength(1);
    expect(drawnIn(screen.made).added).toMatchObject([{ kind, after: ["chat"] }]);
  });

  it("opens the new step on its own page with the keyboard in its name", async () => {
    await using screen = await show({}, () => Promise.resolve({ workId: "edit" }));
    await screen.add("Add a review loop").click();
    const name = screen.getByRole("textbox", { name: "Name", exact: true });
    await expect.element(name).toHaveFocus();
    expect(screen.opened).toEqual([["edit", "review"]]);
  });

  it("leaves an agent where it was dropped, and lets it wait for the chat", async () => {
    await using screen = await show();
    const tool = screen.add("Add an agent").element();
    const { left, top } = tool.getBoundingClientRect();
    const box = ground().getBoundingClientRect();
    const free = [box.left + 40, box.top + 150] as const;
    const send = pointerOn(tool);
    await send("pointerdown", left + 5, top + 5);
    await send("pointermove", ...free);
    await send("pointerup", ...free);
    await expect.poll(() => screen.opened).toEqual([["new-work", "agent"]]);
    expect(drawnIn(screen.made).added).toMatchObject([{ kind: "agent", after: ["chat"] }]);
    expect(keptSteps()).toEqual(["agent"]);
  });

  it("keeps the chat itself: it cannot be removed, moved or changed", async () => {
    await using screen = await show();
    const before = card("chat").getBoundingClientRect().left;
    opener("chat").focus();
    await userEvent.keyboard("{Delete}");
    await expect.element(screen.getByText("This is the chat itself, so it stays.")).toBeVisible();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}c");
    await aMoment();
    expect(card("chat").getBoundingClientRect().left).toBe(before);
    expect(screen.made).toEqual([]);
    expect(keptSteps()).toEqual([]);
  });

  it("says why when the server makes nothing, and the button works again", async () => {
    let asked = 0;
    const refuses = () => {
      asked += 1;
      return Promise.reject(
        new CallError({ reason: "notNow", message: "It is full.", nextAction: "Try later." }),
      );
    };
    await using screen = await show({}, refuses);
    await screen.add("Add a check").click();
    await expect.element(screen.getByText("It is full.")).toBeVisible();
    await screen.add("Add a check").click();
    await expect.poll(() => asked).toBe(2);
    expect(screen.opened).toEqual([]);
  });
});

describe("a chat that cannot grow", () => {
  it.each<[string, Partial<PlainChat>, string | RegExp]>([
    ["works", { state: "working" }, "You can add steps when it has finished."],
    ["has a folder of its own", { ownFolder: true }, /^Its files are in a folder of their own/],
    ["has an agent that no drawing knows", { agent: "unknown" }, /^No drawing can use this agent/],
  ])("has no buttons and no keys while it %s, and says why", async (_what, more, why) => {
    await using screen = await show(more);
    await expect.element(screen.getByText(why)).toBeVisible();
    await expect.element(screen.add("Add an agent")).not.toBeInTheDocument();
    opener("chat").focus();
    await userEvent.keyboard("al");
    await aMoment();
    expect(screen.made).toEqual([]);
  });

  it("leads to the drawing that was begun with it", async () => {
    await using screen = await show({ draftWorkId: "begun" });
    await expect.element(screen.add("Add an agent")).not.toBeInTheDocument();
    await screen.add("Open the drawing").click();
    expect(screen.opened).toEqual([["begun", null]]);
  });
});
