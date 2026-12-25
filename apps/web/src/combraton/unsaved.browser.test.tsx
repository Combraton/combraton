// What was typed and not saved holds back a close, also after the person went to another page.
import "../index.css";

import { CallsContext, HostContext, watchUnsaved } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";

const open = async (at: "setup" | "rules" | "memory", calls = callsOf(at)) => {
  await page.viewport(900, 900);
  return render(
    <HostContext value={{ ...fakeHost(() => undefined), projectName: () => "Fernpost" }}>
      <CallsContext value={calls}>
        <ProjectScreen projectId="pickup" page={at} />
      </CallsContext>
    </HostContext>,
  );
};

const places = () => {
  let now: readonly string[] = [];
  watchUnsaved((next) => (now = next))();
  return now;
};

const isHeldBack = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

const notes = { name: /^notes\.local\.md/ };

it("names the drawing rules until they are as they were", async () => {
  {
    await using screen = await open("rules");
    const text = screen.getByRole("textbox");
    const before = (text.element() as HTMLTextAreaElement).value;
    await text.fill(`${before} And more.`);
    await expect.poll(places).toEqual(["The drawing rules of Fernpost"]);
    await text.fill(before);
    await expect.poll(places).toEqual([]);
    await text.fill(`${before} And more.`);
  }
  await using _ = await open("memory");
  expect(places()).toEqual(["The drawing rules of Fernpost"]);
  expect(isHeldBack()).toBe(true);
});

it("names the setup until it is saved, also when a tick went there and back meanwhile", async () => {
  let answer = () => {};
  const calls = {
    ...callsOf("setup"),
    saveProjectSetup: () => new Promise<object>((done) => (answer = () => done({}))),
  };
  {
    await using screen = await open("setup", calls);
    await screen.getByRole("checkbox", notes).click();
  }
  expect(places()).toContain("Before a run in Fernpost");

  await using screen = await open("setup", calls);
  await expect.element(screen.getByRole("checkbox", notes)).toBeChecked();
  await screen.getByRole("button", { name: "Save" }).click();
  await screen.getByRole("checkbox", notes).click();
  await screen.getByRole("checkbox", notes).click();
  expect(places()).toContain("Before a run in Fernpost");
  answer();
  await expect.poll(places).not.toContain("Before a run in Fernpost");
});

it("lets go of a setup that was never asked for once it is as suggested again", async () => {
  await using screen = await open("setup", callsOf("setup-never-asked"));
  expect(places()).not.toContain("Before a run in Fernpost");
  await screen.getByRole("checkbox", notes).click();
  await expect.poll(places).toContain("Before a run in Fernpost");
  await screen.getByRole("checkbox", notes).click();
  await expect.poll(places).not.toContain("Before a run in Fernpost");
});
