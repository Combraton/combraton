// Every place where a drawing or a run is refused in the person's home folder: the same words, and
// the button that opens another folder.
import "../index.css";

import { type Calls, CallsContext, HostContext } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { homeRefusal, inHomeFolder } from "@combraton/web/examples/lane.ts";
import { projectWith } from "@combraton/web/examples/setup-states.ts";
import { ProjectScreen } from "@combraton/web/project-screen";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { liveExample } from "./liveExample";

const words =
  "~ is your home folder and not one project, so a run cannot work in it. Open the folder of your project instead.";

/** What the person sees, and whether the button leads to a folder. */
async function offersAnotherFolder(opened: readonly string[]) {
  const note = page.getByRole("alert").filter({ hasText: words });
  await expect.element(note).toBeVisible();
  await expect.element(note.getByText("What you began here stays in this project.")).toBeVisible();
  await note.getByRole("button", { name: "Open another folder" }).click();
  expect(opened).toEqual(["folder"]);
  expect(document.body.textContent).not.toContain("git init");
}

const pressed = () => {
  const opened: string[] = [];
  return { opened, host: { openFolder: () => void opened.push("folder") } };
};

it("at Run", async () => {
  const { opened, host } = pressed();
  const { show } = liveExample("draft", () => ({ startRun: inHomeFolder }), { host });
  await using screen = await show();
  await screen.getByRole("button", { name: "Run", exact: true }).click();
  await offersAnotherFolder(opened);
});

it("at a change of the drawing in words", async () => {
  const { opened, host } = pressed();
  const { show } = liveExample("draft", () => ({ askForChange: inHomeFolder }), { host });
  await using screen = await show();
  await screen.getByRole("textbox", { name: "What should be different?" }).fill("Add a test");
  await screen.getByRole("button", { name: "Send" }).click();
  await offersAnotherFolder(opened);
});

it("only once in a low window, where Run and a change were both refused", async () => {
  const { opened, host } = pressed();
  const calls = () => ({ startRun: inHomeFolder, askForChange: inHomeFolder });
  const { show } = liveExample("draft", calls, { host });
  await using screen = await show({}, 1152, 544);
  const run = screen.getByRole("button", { name: "Run", exact: true });
  const notes = () => page.getByRole("alert").elements();
  const change = screen.getByRole("textbox", { name: "What should be different?" });
  // No command was in sight in so low a window, so the first press shows it.
  await run.click();
  await expect
    .element(screen.getByText("Read this command first.", { exact: false }))
    .toBeVisible();
  await expect.element(screen.getByRole("button", { name: /to read$/ })).not.toBeInTheDocument();
  await run.click();
  await expect.poll(notes).toHaveLength(1);
  const [atRun] = notes();
  await change.fill("Add a test");
  await screen.getByRole("button", { name: "Send" }).click();
  await expect.poll(() => atRun!.isConnected).toBe(false);
  await expect.poll(notes).toHaveLength(1);
  await expect.element(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect.element(change).toHaveValue("Add a test");
  await run.click();
  await expect.poll(() => document.querySelector("form [role=alert]")).toBeNull();
  expect(notes()).toHaveLength(1);
  await offersAnotherFolder(opened);
});

it("when an agent is to draw again", async () => {
  const { opened, host } = pressed();
  const { show } = liveExample("could-not-draw", () => ({ askForChange: inHomeFolder }), { host });
  await using screen = await show();
  await screen.getByRole("button", { name: "Let it draw again" }).click();
  await offersAnotherFolder(opened);
});

const templates = async (own: Partial<Calls>) => {
  const { opened, host } = pressed();
  await page.viewport(1440, 900);
  const screen = await render(
    <HostContext value={{ ...fakeHost(() => undefined), ...host }}>
      <CallsContext value={{ ...callsOf("templates"), ...own }}>
        <ProjectScreen projectId="pickup" page="templates" />
      </CallsContext>
    </HostContext>,
  );
  return { opened, screen };
};

it("when an agent is to write a template", async () => {
  const { opened, screen } = await templates({ describeTemplate: inHomeFolder });
  await using _ = screen;
  await screen.getByRole("button", { name: "New template" }).click();
  await screen.getByRole("button", { name: "Describe it" }).click();
  await screen.getByRole("textbox", { name: /What is the template for/ }).fill("Mend a bug");
  await screen.getByRole("button", { name: "Write the template" }).click();
  await offersAnotherFolder(opened);
});

it("before the fields of a template are filled in, and at Before a run", async () => {
  const getProject = projectWith(null, { problem: "notGit", refusal: homeRefusal });
  const { opened, screen } = await templates({ getProject });
  await using _ = screen;
  const setup = page.getByRole("region", { name: "Before a run" });
  await expect.element(setup.getByRole("alert")).toMatchTextContent(words);
  await screen.getByRole("button", { name: "Use Build, then review" }).click();
  const dialog = page.getByRole("dialog");
  await expect.element(dialog.getByText("What should be built?")).toBeVisible();
  await expect.element(dialog.getByRole("alert")).toMatchTextContent(words);
  await dialog.getByRole("button", { name: "Open another folder" }).click();
  expect(opened).toEqual(["folder"]);
});

it("keeps the rules for drawing in a project without git, and says at Before a run why none can work", async () => {
  const saved: string[] = [];
  const { getProject } = callsOf("setup-no-git");
  const { screen } = await templates({
    getProject: async (input) => ({ ...(await getProject(input)), drawingRules: "Old rules" }),
    saveDrawingRules: async ({ text }) => {
      saved.push(text);
      return {};
    },
  });
  await using _ = screen;
  const rules = page.getByRole("textbox", { name: "Your rules for drawing" });
  await expect.element(rules).toHaveValue("Old rules");
  await rules.fill("New rules");
  await page.getByRole("button", { name: "Save rules" }).click();
  await expect.poll(() => saved).toEqual(["New rules"]);
  const note = page.getByRole("region", { name: "Before a run" }).getByRole("alert");
  await expect
    .element(note)
    .toMatchTextContent(
      "~/code/pickup is not a git repository, so a run cannot get a folder of its own. Run “git init” in it and commit your files, then try again.",
    );
  await expect.element(note.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(page.getByRole("alert").elements()).toHaveLength(1);
});
