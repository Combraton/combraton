// The panel beside a drawing has two levels: the whole workflow, and one step of it.
import { CallsContext, HostContext, plainDrawing, type WorkPlace } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { type PlainChat, PlainChatScreen } from "@combraton/web/plain-chat";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { aMoment, liveExample, rememberPanel } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const step = page.getByRole("complementary", { name: "Build the retry queue" });
const card = page.getByRole("button", { name: /^Build the retry queue\. / });
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const back = button(/^Back to the whole workflow/);
const show = button("Show the whole workflow");
const theDrawing = page.getByRole("group", { name: "The drawing" });

// A narrow page: the panel lies over the drawing.
const narrow = 800;

describe("beside the drawing", () => {
  it("stands the whole workflow while no card is chosen", async () => {
    await using _screen = await liveExample("running").show();
    await expect.element(workflow).toBeVisible();
    await expect
      .element(workflow.getByRole("heading", { name: "The whole workflow" }))
      .toBeVisible();
    await expect
      .element(workflow.getByRole("tab", { name: "Plan" }))
      .toHaveAttribute("aria-selected", "true");
    // Only what has something to show is offered.
    expect(workflow.getByRole("tab").elements()).toHaveLength(1);
  });

  it("stands a step once its card is chosen, and one press leads back", async () => {
    await using _screen = await liveExample("running").show();
    await card.click();
    await expect.element(step).toBeVisible();
    await expect.element(workflow).not.toBeInTheDocument();
    await back.click();
    await expect.element(workflow).toBeVisible();
    await expect.element(step).not.toBeInTheDocument();
    await expect.element(card).toHaveFocus();
  });

  it("leads back by Escape too, with the keyboard on the card", async () => {
    await using _screen = await liveExample("done").show();
    await card.click();
    await step.getByRole("searchbox", { name: "Search this chat" }).click();
    await userEvent.keyboard("{Escape}");
    await expect.element(workflow).toBeVisible();
    await expect.element(card).toHaveFocus();
  });

  it("stays when Escape is pressed on the whole workflow", async () => {
    await using _screen = await liveExample("running").show();
    await workflow.getByRole("tab", { name: "Plan" }).click();
    await userEvent.keyboard("{Escape}{Escape}");
    await aMoment();
    await expect.element(workflow).toBeVisible();
  });

  it("can be hidden, stays so after a reload, and is shown again", async () => {
    using _panel = rememberPanel("shown");
    {
      await using _screen = await liveExample("running").show();
      await button("Hide this panel").click();
      await expect.element(workflow).not.toBeInTheDocument();
      await expect.element(show).toHaveFocus();
    }
    await using _again = await liveExample("running").show();
    await expect.element(show).toBeVisible();
    expect(workflow.elements()).toHaveLength(0);
    await show.click();
    await expect.element(workflow).toBeVisible();
    await expect.element(workflow.getByRole("tab", { name: "Plan" })).toHaveFocus();
  });

  it("is there again on the next page once it was shown again", async () => {
    using _panel = rememberPanel("hidden");
    {
      await using _screen = await liveExample("running").show();
      await show.click();
      await expect.element(workflow).toBeVisible();
    }
    await using _again = await liveExample("running").show();
    await expect.element(workflow).toBeVisible();
  });

  it("opens the step that a link names, also an old one", async () => {
    await using _screen = await liveExample("running").show({ stepId: "build" });
    await expect.element(step).toBeVisible();
    await expect.element(back).toBeVisible();
  });

  it("opens the workflow for an old link that names no step, and for one that names a tab", async () => {
    for (const place of [{ runId: "running-run" }, { whole: "plan" }] as Partial<WorkPlace>[]) {
      await using _screen = await liveExample("running").show(place);
      await expect.element(workflow).toBeVisible();
    }
  });

  it("opens a named tab also where the panel was hidden", async () => {
    using _panel = rememberPanel("hidden");
    await using _screen = await liveExample("running").show({ whole: "plan" });
    await expect.element(workflow).toBeVisible();
  });

  it("leaves room for the list of what waits, and comes back after it", async () => {
    await using _screen = await liveExample("question").show();
    await button(/^Needs you/).click();
    await expect.element(page.getByRole("complementary", { name: "Needs you" })).toBeVisible();
    await expect.element(workflow).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(workflow).toBeVisible();
  });
});

describe("a workflow of one step", () => {
  it("opens on the step, with the workflow one press behind", async () => {
    await using _screen = await liveExample("one-step").show();
    await expect.element(back).toBeVisible();
    await expect.element(workflow).not.toBeInTheDocument();
    await back.click();
    await expect.element(workflow).toBeVisible();
  });

  it("does not cover the drawing on a narrow page", async () => {
    await using _screen = await liveExample("one-step").show({}, narrow);
    await expect.element(theDrawing).toBeVisible();
    await aMoment();
    expect(page.getByRole("complementary").elements()).toHaveLength(0);
  });
});

describe("on a narrow page", () => {
  it("does not cover the drawing when the page opens", async () => {
    await using _screen = await liveExample("running").show({}, narrow);
    await expect.element(show).toBeVisible();
    await aMoment();
    expect(page.getByRole("complementary").elements()).toHaveLength(0);
  });

  it("lies over the drawing when asked, and one button leads to the drawing", async () => {
    await using _screen = await liveExample("running").show({}, narrow);
    await show.click();
    await expect.element(workflow).toBeVisible();
    await workflow.getByRole("button", { name: "Show the drawing" }).click();
    await expect.element(workflow).not.toBeInTheDocument();
    await expect.element(show).toHaveFocus();
    // That was no wish to hide it on a large window.
    expect(localStorage.getItem("combraton.workflow-panel")).toBeNull();
  });

  it("says the state of the workflow in whole words on a phone", async () => {
    await using _screen = await liveExample("draft").show({}, 360);
    await show.click();
    const words = workflow.getByText("Draft, 7 steps", { exact: true });
    await expect.element(words).toBeVisible();
    expect(words.element().scrollWidth).toBeLessThanOrEqual(words.element().clientWidth);
  });

  it("goes when the dimmed drawing is pressed, and by Escape", async () => {
    await using _screen = await liveExample("running").show({}, narrow);
    await show.click();
    await expect.element(workflow).toBeVisible();
    const veil = document.querySelector("[data-veil]")!.getBoundingClientRect();
    (document.elementFromPoint(veil.left + 20, veil.top + 200) as HTMLElement).click();
    await expect.element(workflow).not.toBeInTheDocument();
    await show.click();
    await expect.element(workflow).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(workflow).not.toBeInTheDocument();
  });

  it("leads from a step both to the drawing and to the workflow", async () => {
    await using _screen = await liveExample("running").show({}, narrow);
    await card.click();
    await expect.element(step).toBeVisible();
    await step.getByRole("button", { name: "Show the drawing" }).click();
    await expect.element(page.getByRole("complementary")).not.toBeInTheDocument();
    await expect.element(card).toHaveFocus();
    await card.click();
    await back.click();
    await expect.element(workflow).toBeVisible();
  });

  it("keeps the keyboard off the drawing under the panel", async () => {
    await using _screen = await liveExample("running").show({ whole: "plan" }, narrow);
    await expect.element(workflow).toBeVisible();
    expect(document.querySelector("main")!.inert).toBe(true);
  });
});

describe("a normal chat with one card", () => {
  const chat: PlainChat = {
    chatId: "chat-1",
    projectId: "fernpost",
    title: "Why is the build slow?",
    agent: "codex",
    state: "done",
    createdAt: "2026-12-24T10:00:00.000Z",
    turn: { startedAt: "2026-12-24T10:00:00.000Z", endedAt: "2026-12-24T10:00:38.000Z" },
    files: 2,
    answered: true,
    inProject: true,
    ownFolder: false,
    begun: null,
    lastWorkId: null,
    ranAt: null,
    askedAt: null,
  };

  function OneCard() {
    const [place, setPlace] = useState(plainDrawing);
    const onPlace = (next: Partial<WorkPlace>) => setPlace({ ...plainDrawing, ...next });
    return (
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("running")}>
          <div className="flex h-200 w-288 flex-col">
            <PlainChatScreen chat={chat} place={place} onPlace={onPlace} problem={null} />
          </div>
        </CallsContext>
      </HostContext>
    );
  }

  it("has no level of the workflow: its panel is the chat, and closes to the drawing", async () => {
    await page.viewport(1440, 900);
    await using _screen = await render(<OneCard />);
    await expect.element(theDrawing).toBeVisible();
    await aMoment();
    expect(page.getByRole("complementary").elements()).toHaveLength(0);
    expect(show.elements()).toHaveLength(0);
    await page.getByRole("button", { name: /^Why is the build slow\?/ }).click();
    await expect.element(page.getByRole("complementary")).toBeVisible();
    expect(back.elements()).toHaveLength(0);
    await button(/^Back to the drawing/).click();
    await expect.element(page.getByRole("complementary")).not.toBeInTheDocument();
  });
});

describe("Run", () => {
  it("makes room for the whole drawing, and the workflow stands beside it", async () => {
    const { watchWork } = callsOf("edit");
    const example = liveExample("edit", () => ({
      watchWork,
      startRun: async () => ({ runId: "run-1" }),
    }));
    await using _screen = await example.show({ stepId: "build" });
    await expect.element(step).toBeVisible();
    await button("Run").click();
    await expect.element(step).not.toBeInTheDocument();
    await expect.element(workflow).toBeVisible();
  });

  it("leaves nothing over the drawing on a narrow page", async () => {
    await using _screen = await liveExample("edit", () => ({
      startRun: async () => ({ runId: "run-1" }),
    })).show({}, narrow);
    await button("Run").click();
    await aMoment();
    expect(page.getByRole("complementary").elements()).toHaveLength(0);
  });
});

describe("words that were typed for the whole drawing", () => {
  const field = page.getByRole("textbox", { name: "What should be different?" });

  it("stay through a click on a card, through hiding the panel, and through a look elsewhere", async () => {
    using _panel = rememberPanel("shown");
    await using _screen = await liveExample("edit").show();
    await field.fill("Let Codex review it too");
    await card.click();
    await expect.element(step).toBeVisible();
    await back.click();
    await expect.element(field).toHaveValue("Let Codex review it too");
    await button("Hide this panel").click();
    await expect.element(field).not.toBeInTheDocument();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    await show.click();
    await expect.element(field).toHaveValue("Let Codex review it too");
    await field.fill("");
  });

  it("keep the layer of a narrow page open when Escape is pressed", async () => {
    await using _screen = await liveExample("edit").show({ whole: "plan" }, narrow);
    await field.fill("Let Codex review it too");
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(field).toHaveValue("Let Codex review it too");
    await field.fill("");
  });
});
