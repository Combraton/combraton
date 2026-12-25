// The two pages before there is a drawing: the ways to one, and "Open a project".
import "../index.css";

import { CallsContext, HostContext, useStart } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { OpenProject } from "@combraton/web/open-project";
import { StartPanel } from "@combraton/web/start-panel";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";

const host = fakeHost(() => undefined);
const calls = callsOf("start");

function Panel() {
  const start = useStart({
    boxKey: "ways",
    createWork: calls.createWork,
    agents: host.agents,
    projectId: "fernpost",
    chatId: null,
  });
  return <StartPanel projectId="fernpost" start={start} onDraw={() => undefined} />;
}

const panel = () =>
  render(
    <HostContext value={host}>
      <CallsContext value={calls}>
        <Panel />
      </CallsContext>
    </HostContext>,
  );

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
    await expect.element(screen.getByText(/^Ready to work: Claude, Codex\./)).toBeVisible();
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
