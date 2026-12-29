// "Describe it" for a new template: who writes it, and with which model.
import "../index.css";

import { CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { modelButton, pickModel } from "./stepForm";

const host = fakeHost(() => undefined);

const newTemplate = async () => {
  const sent: unknown[] = [];
  const calls = {
    ...callsOf("templates"),
    describeTemplate: async (input: unknown) => {
      sent.push(input);
      return { workflow: null, problems: [], canRun: false };
    },
  };
  const pageWith = (agents: typeof host.agents) => (
    <HostContext value={{ ...host, agents }}>
      <CallsContext value={calls}>
        <ProjectScreen projectId="pickup" page="templates" />
      </CallsContext>
    </HostContext>
  );
  const screen = await render(pageWith(host.agents));
  await screen.getByRole("button", { name: "New template" }).click();
  await screen.getByRole("button", { name: "Describe it" }).click();
  await screen.getByRole("textbox", { name: /What is the template for/ }).fill("Mend a bug");
  return { screen, sent, pageWith };
};

it("sends the chosen model, and names the usual one", async () => {
  const { screen, sent } = await newTemplate();
  await using _ = screen;
  await expect.element(modelButton()).toHaveTextContent("Claude Opus 5.6 (usual)");
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Who writes it" }), "Codex");
  await expect.element(modelButton()).toHaveTextContent("GPT-6 Sol (usual)");
  await pickModel("sol");
  await screen.getByRole("button", { name: "Write the template" }).click();
  await expect
    .poll(() => sent)
    .toEqual([{ projectId: "pickup", words: "Mend a bug", agent: "codex", model: "gpt-6-sol" }]);
});

it("takes the usual one, and says so, when the chosen model is not offered any more", async () => {
  const { screen, sent, pageWith } = await newTemplate();
  await using _ = screen;
  await pickModel("opus 5.6");
  await screen.rerender(pageWith(host.agents.map((one) => ({ ...one, models: [] }))));
  await expect
    .element(
      screen.getByText(
        "Claude Opus 5.6 is not offered any more, so the usual one writes the template.",
      ),
    )
    .toBeVisible();
  await screen.getByRole("button", { name: "Write the template" }).click();
  await expect
    .poll(() => sent)
    .toEqual([{ projectId: "pickup", words: "Mend a bug", agent: "claude", model: null }]);
});
