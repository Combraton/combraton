// The answer before the first run can be found again and changed, also a yes to copying keys.
import "../index.css";

import { CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";

const open = async (calls: ReturnType<typeof callsOf>, at: "memory" | "setup" = "setup") => {
  await page.viewport(900, 900);
  const opened: unknown[] = [];
  const host = fakeHost(() => undefined);
  const screen = await render(
    <HostContext value={{ ...host, openProject: (...where) => opened.push(where) }}>
      <CallsContext value={calls}>
        <ProjectScreen projectId="pickup" page={at} />
      </CallsContext>
    </HostContext>,
  );
  return { screen, opened };
};

it("stands beside the memory and the templates", async () => {
  const { screen, opened } = await open(callsOf("setup"), "memory");
  await using _ = screen;
  await screen.getByRole("button", { name: "Before a run" }).click();
  expect(opened).toEqual([["pickup", "setup"]]);
});

it("takes back the yes to copying a file with keys", async () => {
  const sent: unknown[] = [];
  const calls = {
    ...callsOf("setup"),
    saveProjectSetup: async (input: unknown) => {
      sent.push(input);
      return {};
    },
  };
  const { screen } = await open(calls);
  await using _ = screen;
  const save = screen.getByRole("button", { name: "Save" });
  const keys = screen.getByRole("checkbox", { name: /^\.env/ });
  await expect.element(keys).toBeChecked();
  await expect.element(save).toBeDisabled();
  await keys.click();
  await expect.element(screen.getByText("Not saved yet.")).toBeVisible();
  await save.click();
  await expect.element(screen.getByText("Saved. The next run takes this.")).toBeVisible();
  expect(sent).toEqual([
    { projectId: "pickup", setup: { prepareCommand: "npm ci", copyFiles: [] } },
  ]);
  await keys.click();
  await expect.element(save).toBeEnabled();
});

it("keeps what was changed when it could not be saved", async () => {
  const { screen } = await open(callsOf("setup-refused"));
  await using _ = screen;
  const keys = screen.getByRole("checkbox", { name: /^\.env/ });
  await keys.click();
  await screen.getByRole("button", { name: "Save" }).click();
  await expect.element(screen.getByText("Combraton could not save your answer.")).toBeVisible();
  await expect.element(keys).not.toBeChecked();
  await expect.element(screen.getByText("Not saved yet.")).toBeVisible();
});

it("keeps a change that is not saved while the person looks elsewhere, until it is saved", async () => {
  const saves = { ...callsOf("setup"), saveProjectSetup: async () => ({}) };
  const changed = { name: /^notes\.local\.md/ };
  {
    const { screen } = await open(saves);
    await using _ = screen;
    await screen.getByRole("checkbox", changed).click();
  }
  {
    const { screen } = await open(saves);
    await using _ = screen;
    await expect.element(screen.getByRole("checkbox", changed)).toBeChecked();
    await expect.element(screen.getByText("Not saved yet.")).toBeVisible();
    await screen.getByRole("button", { name: "Save" }).click();
    await expect.element(screen.getByText("Saved. The next run takes this.")).toBeVisible();
  }
  // Nothing is kept any more, so the page shows what the server holds.
  const { screen } = await open(saves);
  await using _ = screen;
  await expect.element(screen.getByRole("checkbox", changed)).not.toBeChecked();
});
