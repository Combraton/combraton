// The two pages before there is a drawing: the ways to one, and "Open a project".
import "../index.css";

import type { WorkRow } from "@combraton/drawing/views";
import { type Calls, CallsContext, HostContext, useStart } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { OpenProject } from "@combraton/web/open-project";
import { ProjectScreen } from "@combraton/web/project-screen";
import { StartPanel } from "@combraton/web/start-panel";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";

const host = fakeHost(() => undefined);
const calls = callsOf("start");

// What stands above a message box outlives its screen, so each test has a box of its own.
let boxes = 0;
const newBox = () => `box ${(boxes += 1)}`;

function Panel({ agents }: { readonly agents: typeof host.agents }) {
  const [boxKey] = useState(newBox);
  const start = useStart({
    boxKey,
    createWork: calls.createWork,
    agents,
    projectId: "fernpost",
    chatId: null,
  });
  return <StartPanel projectId="fernpost" start={start} onDraw={() => undefined} />;
}

const panel = (agents = host.agents) =>
  render(
    <HostContext value={{ ...host, agents }}>
      <CallsContext value={calls}>
        <Panel agents={agents} />
      </CallsContext>
    </HostContext>,
  );

/** Whether something else stands over the lower edge of a field. */
function isCovered(field: Element) {
  const { left, bottom } = field.getBoundingClientRect();
  return document.elementFromPoint(left + 20, bottom - 3) !== field;
}

/** Ends the larger letters of a test. */
function lettersTwiceAsLarge() {
  document.documentElement.style.fontSize = "200%";
  return { [Symbol.dispose]: () => document.documentElement.style.removeProperty("font-size") };
}

describe("the ways to a drawing", () => {
  it("brings every template into sight with the arrow keys, also on a phone", async () => {
    await page.viewport(360, 760);
    await using screen = await panel();
    const last = screen.getByRole("radio").last();
    await expect.element(screen.getByText("Safe dependency upgrade")).not.toBeInViewport();
    await screen.getByText("Draw it for me").click();
    // The one before the first is the last one.
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(last).toBeChecked();
    await expect
      .element(screen.getByText("Safe dependency upgrade").first())
      .toBeInViewport({ ratio: 1 });
  });

  it("goes back to the agent when the template is cancelled", async () => {
    await page.viewport(1184, 844);
    await using screen = await panel();
    await screen.getByText("Build, then review").click();
    await expect
      .element(screen.getByRole("combobox", { name: "Drawn by" }))
      .not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Cancel the template" }).click();
    await expect.element(screen.getByRole("radio", { name: "Draw it for me" })).toBeChecked();
    await expect.element(screen.getByRole("combobox", { name: "Drawn by" })).toBeVisible();
    // The button that was pressed is gone, so the keyboard goes to what is chosen now.
    await expect.element(screen.getByRole("radio", { name: "Draw it for me" })).toHaveFocus();
  });

  it("can be left without an agent too, and then asks for no goal that nobody can draw", async () => {
    await using screen = await panel([]);
    const noAgent = screen.getByText(/^No agent is ready to draw\./);
    await expect.element(noAgent).toBeVisible();
    await expect.element(screen.getByText(/^Write your goal below/)).not.toBeInTheDocument();
    await screen.getByText("Build, then review").click();
    await expect.element(noAgent).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Cancel the template" }).click();
    await expect.element(noAgent).toBeVisible();
    await screen.getByText("Build, then review").click();
    await screen.getByText("Draw it for me").click();
    await expect.element(noAgent).toBeVisible();
  });

  it("shows the first field of a template in a low window, and every name", async () => {
    const fieldInSight = async (width: number, height: number) => {
      await page.viewport(width, height);
      await using screen = await panel();
      await expect.element(screen.getByText(/^An agent draws the steps/)).toBeVisible();
      await screen.getByText("Build, then review").click();
      const field = screen.getByRole("textbox").first();
      await expect.element(field).toBeInViewport({ ratio: 1 });
      const foot = screen.getByRole("button", { name: "Show the drawing" }).element();
      const top = foot.closest("div.sticky")?.getBoundingClientRect().top ?? 0;
      expect(field.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(top);
      await expect.element(screen.getByText("Draw it for me")).toBeInViewport({ ratio: 1 });
      expect(screen.getByRole("radio").elements().length).toBeGreaterThan(3);
      await expect.element(screen.getByText(/^An agent draws the steps/)).not.toBeVisible();
    };
    await fieldInSight(720, 450);
    using _large = lettersTwiceAsLarge();
    await fieldInSight(1440, 900);
  });

  it("scrolls to the first field on a phone with large letters, and shows it whole", async () => {
    await page.viewport(360, 760);
    using _large = lettersTwiceAsLarge();
    await using screen = await panel();
    await screen.getByText("Build, then review").click();
    const field = screen.getByRole("textbox").first();
    await expect.element(field).toBeInViewport({ ratio: 1 });
    expect(isCovered(field.element())).toBe(false);
  });

  it("never lets the foot cover the field that has the keyboard", async () => {
    await page.viewport(720, 450);
    await using screen = await panel();
    await screen.getByText("Build, then review").click();
    await userEvent.keyboard("{Tab}{Tab}");
    const field = screen.getByRole("textbox").nth(1);
    await expect.element(field).toHaveFocus();
    expect(isCovered(field.element())).toBe(false);
  });
});

describe("a template from one of the workflows", () => {
  const all = callsOf("templates");
  const rowsNow: WorkRow[] = [];
  all.watchAllWork(
    {},
    (update) => (update.type === "whole" ? rowsNow.push(...update.rows) : undefined),
    () => undefined,
  );
  // The dialog at "From one of your workflows", with a list of work that the test changes.
  async function theWay() {
    await page.viewport(1184, 844);
    let rows: readonly WorkRow[] = rowsNow;
    let tell = () => {};
    const watchAllWork: Calls["watchAllWork"] = (_input, onUpdate) => {
      tell = () => onUpdate({ type: "whole", rows });
      tell();
      return () => undefined;
    };
    const screen = await render(
      <HostContext value={host}>
        <CallsContext value={{ ...all, watchAllWork }}>
          <ProjectScreen projectId="fernpost" page="templates" />
        </CallsContext>
      </HostContext>,
    );
    const open = async () => {
      await screen.getByRole("button", { name: "New template" }).click();
      await screen.getByRole("button", { name: "From one of your workflows" }).click();
    };
    await open();
    const which = screen.getByRole("combobox", { name: "Which drawing?" });
    // By its id: many examples have the same title, and a new one can come before it.
    await which.selectOptions("edit");
    const tick = screen.getByRole("checkbox", { name: /^npm / }).first();
    const without = (workId: string) => {
      rows = rows.filter((row) => row.workId !== workId);
      tell();
    };
    return { screen, open, which, tick, without };
  }

  it("keeps the drawing and the ticks when the dialog is left with Escape", async () => {
    const { screen, open, which, tick } = await theWay();
    await using _screen = screen;
    await tick.click();
    await userEvent.keyboard("{Escape}");
    await expect.element(which).not.toBeInTheDocument();
    await open();
    await expect.element(which).not.toHaveValue("");
    await expect.element(tick).toBeChecked();
  });

  it("chooses nothing once the work of the kept drawing is gone from the list", async () => {
    const { screen, open, which, tick, without } = await theWay();
    await using _screen = screen;
    await expect.element(tick).toBeVisible();
    const chosen = (which.element() as HTMLSelectElement).value;
    await userEvent.keyboard("{Escape}");
    without(chosen);
    await open();
    await expect.element(which).toHaveValue("");
    await expect.element(tick).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: "Make a template of it" }))
      .not.toBeInTheDocument();
  });
});

describe("before there is a project", () => {
  it("offers a folder and a start without one, and names the agents that are ready", async () => {
    const pressed: string[] = [];
    await using screen = await render(
      <OpenProject
        agents={["claude", "codex"]}
        onChoose={() => pressed.push("folder")}
        onWithout={() => pressed.push("without")}
      />,
    );
    await expect.element(screen.getByText(/^Ready to work: Claude Code, Codex\./)).toBeVisible();
    await screen.getByRole("button", { name: "Choose a folder" }).click();
    await screen.getByRole("button", { name: "Start without a project" }).click();
    expect(pressed).toEqual(["folder", "without"]);
  });

  it("claims no agent and offers no start without a project where there is none", async () => {
    await using screen = await render(
      <OpenProject agents={[]} onChoose={() => undefined} onWithout={null} />,
    );
    await expect.element(screen.getByRole("button", { name: "Choose a folder" })).toBeVisible();
    expect(screen.getByText(/Ready to work/).elements()).toHaveLength(0);
    expect(screen.getByRole("button").elements()).toHaveLength(1);
  });
});
