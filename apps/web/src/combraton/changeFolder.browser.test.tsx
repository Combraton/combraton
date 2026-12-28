// What was typed for a template while a new chat goes to another folder: nothing is written over or lost.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings as groupingOf,
} from "@combraton-base/client-runtime/state/project-grouping";
import { ProjectId } from "@combraton-base/contracts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "@combraton/web/start-panel";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { ENVIRONMENT_ID, PROJECT_ID, threadWithHistory } from "../../test/fakeEnvironment";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { getClientSettings } from "../hooks/useSettings";
import { readProjects } from "../state/entities";
import { forgetBox } from "./startBoxes";
import { firstQuestion, usual } from "./startBoxesExample";
import { places } from "./unsavedPlaces";
import { addressOf, wholeApp } from "./wholeAppExample";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; places and keys go through the real app
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const garden = ProjectId.make("project-garden");
const { listTemplates } = callsOf("start");

/** A new chat in each project, in an app whose second project has all templates or not `usual`. */
async function newChats(name: string, gardenHasIt: boolean) {
  const before = useComposerDraftStore.getState();
  const screen = await wholeApp(addressOf.chat("plain"), {
    threads: [threadWithHistory("plain", 3)],
    extraProjects: [{ id: garden, title: "garden" }],
    project: {
      listTemplates: async (input) => {
        const { templates, broken } = await listTemplates(input);
        const isThere = input.projectId === PROJECT_ID || gardenHasIt;
        return {
          templates: templates.filter(({ workflow }) => isThere || workflow.name !== usual),
          broken,
        };
      },
    },
  });
  await expect.poll(() => readProjects().length).toBe(2);
  const [first, second] = [PROJECT_ID, garden].map((projectId) => {
    const draftId = DraftId.make(`draft-${name}-${projectId}`);
    const project = readProjects().find(({ id }) => id === projectId)!;
    before.setLogicalProjectDraftThreadId(
      deriveLogicalProjectKeyFromSettings(project, groupingOf(getClientSettings())),
      scopeProjectRef(ENVIRONMENT_ID, projectId),
      draftId,
    );
    return () => screen.router.navigate({ to: "/draft/$draftId", params: { draftId } });
  });
  await first!();
  return {
    openFirst: first!,
    openSecond: second!,
    [Symbol.asyncDispose]: async () => {
      await screen[Symbol.asyncDispose]();
      useComposerDraftStore.setState(before, true);
    },
  };
}

const button = (name: string) => page.getByRole("button", { name, exact: true });
const way = (name: string) => page.getByRole("radio", { name });
const workflow = () => button("Workflow").click();
const isIn = (project: "render" | "garden") => {
  const folder = project === "garden" ? "/workspace/garden" : /^\/workspace(\/render)?$/;
  return expect.element(page.getByRole("main").getByText(folder)).toBeVisible();
};
const goTo = async (project: "render" | "garden") => {
  await button("Change the folder").click();
  await page.getByRole("option", { name: new RegExp(project) }).click();
  await isIn(project);
};
const answer = async (text: string) => {
  await way(usual).click({ force: true });
  await firstQuestion().fill(text);
};
const write = async (words: string) => {
  if (words === "") return;
  await page.getByTestId("composer-editor").click();
  await userEvent.keyboard(words);
};
const isChosen = () =>
  expect
    .element(page.getByRole("button", { name: "Workflow", exact: true, pressed: true }))
    .toBeVisible();

// With words the chat itself goes to the other folder. Without any, the new chat there opens.
const both = [{ words: "" }, { words: "A status page" }];

it.each(both)("goes along where the folder has the template, with “$words”", async ({ words }) => {
  await using _ = await newChats(`along-${words.length}`, true);
  await write(words);
  await workflow();
  await answer("Answer of the first");
  await goTo("garden");
  await expect.element(firstQuestion()).toHaveValue("Answer of the first");
  await firstQuestion().fill("");
});

it.each(both)("waits where the folder lacks the template, with “$words”", async ({ words }) => {
  await using _ = await newChats(`lacks-${words.length}`, false);
  await write(words);
  await workflow();
  await answer("Answer of the first");
  await goTo("garden");
  await isChosen();
  await expect.element(way("Draw it for me")).toBeChecked();
  expect(places()).not.toEqual([]);
  await goTo("render");
  await expect.element(firstQuestion()).toHaveValue("Answer of the first");
  await firstQuestion().fill("");
  await expect.poll(places).toEqual([]);
});

it("keeps the answers that wait when the chat that left them is deleted in the other folder", async () => {
  await using _ = await newChats("deleted", false);
  await write("A status page");
  await workflow();
  await answer("Answer of the first");
  await goTo("garden");
  await expect.element(way("Draw it for me")).toBeChecked();
  const moved = useComposerDraftStore
    .getState()
    .getDraftSession(DraftId.make(`draft-deleted-${PROJECT_ID}`))!;
  expect(moved.projectId).toBe(garden);
  forgetBox(moved);
  await button("New chat").click();
  await page
    .getByRole("dialog")
    .getByRole("option", { name: /render/ })
    .click();
  await isIn("render");
  await workflow();
  await way(usual).click({ force: true });
  await expect.element(firstQuestion()).toHaveValue("Answer of the first");
  await firstQuestion().fill("");
  await expect.poll(places).toEqual([]);
});

it.each(both)("writes over nothing that was typed there, with “$words”", async ({ words }) => {
  await using app = await newChats(`both-${words.length}`, true);
  await write(words);
  await workflow();
  await answer("Answer of the first");
  await app.openSecond();
  await isIn("garden");
  await workflow();
  await answer("Answer of the second");
  await app.openFirst();
  await isIn("render");
  await goTo("garden");
  if (words !== "") {
    // The words stay in sight, and the template has its answers when it is opened.
    await expect.element(page.getByTestId("composer-editor")).toMatchTextContent(words);
    await way(usual).click({ force: true });
  }
  await expect.element(firstQuestion()).toHaveValue("Answer of the second");
  await goTo("render");
  await expect.element(firstQuestion()).toHaveValue("Answer of the first");
});
