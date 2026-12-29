// In which folder a new chat works: the question at "New chat", the line over the message box, and
// what Workflow says in a folder where nothing can run and in a chat without a project.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { ProjectId, WS_METHODS } from "@combraton-base/contracts";
import { homeRefusal } from "@combraton/web/examples/lane.ts";
import { projectWith } from "@combraton/web/examples/setup-states.ts";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "@combraton/web/choose-folder";
import "@combraton/web/start-panel";
import type { FakeDriver } from "../../test/fakeEnvironment";
import {
  answerRpc,
  ENVIRONMENT_ID,
  PROJECT_ID,
  threadWithHistory,
} from "../../test/fakeEnvironment";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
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

type App = Awaited<ReturnType<typeof wholeApp>>;

const inHome = projectWith(null, { problem: "notGit", refusal: homeRefusal });

const scratch = ProjectId.make("project-scratch");
const garden = ProjectId.make("project-garden");
const given = {
  threads: [threadWithHistory("plain", 3)],
  extraProjects: [
    { id: garden, title: "garden" },
    { id: scratch, title: "scratch" },
  ],
  scratchWorkspaceRoot: "/workspace/scratch",
};

let drafts = 0;
/** A new chat that is still empty, in this project. The store is as before at the end. */
function newChatIn(projectId: ProjectId) {
  const before = useComposerDraftStore.getState();
  const draftId = DraftId.make(`draft-folder-${(drafts += 1)}`);
  before.setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, projectId), draftId);
  return {
    address: `/draft/${draftId}`,
    [Symbol.dispose]: () => useComposerDraftStore.setState(before, true),
  };
}

const at = (screen: App) => screen.router.state.location.pathname;
const projectNow = (screen: App) =>
  useComposerDraftStore.getState().getDraftSession(DraftId.make(at(screen).split("/").at(-1)!))
    ?.projectId;
const list = () => page.getByRole("dialog");
const button = (name: string) => page.getByRole("button", { name, exact: true });
const chosen = (name: string) => page.getByRole("button", { name, exact: true, pressed: true });
const folders = () => page.getByRole("region", { name: "New workflow" });
const messageBox = () => page.getByTestId("composer-editor");

describe("New chat", () => {
  it("asks for the folder, with the current project chosen, so that Enter is enough", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    await button("New chat").click();
    const options = list().getByRole("option");
    await expect.element(options.first()).toMatchTextContent(/render/);
    await expect.element(options.first()).toHaveAttribute("data-active");
    await expect.element(list().getByText("/workspace/garden")).toBeVisible();
    await expect.element(list().getByText("Open another folder")).toBeVisible();
    await expect.element(list().getByText("Skip: chat without a project")).toBeVisible();
    expect(at(screen)).toBe(addressOf.chat("plain"));
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => at(screen)).toMatch(/^\/draft/);
    expect(projectNow(screen)).toBe(PROJECT_ID);
  });

  it("asks also with one project only", async () => {
    await using screen = await wholeApp(addressOf.chat("plain"), { threads: given.threads });
    await button("New chat").click();
    await expect.element(list().getByText("Open another folder")).toBeVisible();
    expect(at(screen)).toBe(addressOf.chat("plain"));
  });

  it("keeps “Open another folder” in sight and in reach under many projects", async () => {
    const extraProjects = Array.from({ length: 12 }, (_, at) => ({
      id: ProjectId.make(`project-${at}`),
      title: `folder ${at}`,
    }));
    await using _ = await wholeApp(addressOf.chat("plain"), { ...given, extraProjects });
    await button("New chat").click();
    const other = list().getByRole("option", { name: "Open another folder" });
    await expect.element(other).toBeInViewport({ ratio: 1 });
    const bar = list().getByText("Navigate", { exact: true }).element();
    expect(other.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      bar.getBoundingClientRect().top,
    );
    // One step up from the first row is the last one.
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(other).toHaveAttribute("data-active");
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(other).not.toHaveAttribute("data-active");
    await other.click();
    await expect.element(list().getByText("Skip: chat without a project")).not.toBeInTheDocument();
  });

  it("starts a chat without a project with Skip", async () => {
    using _answer = answerRpc(WS_METHODS.projectsEnsureScratch, () =>
      Effect.succeed({ projectId: scratch }),
    );
    await using screen = await wholeApp(addressOf.chat("plain"), given);
    await button("New chat").click();
    await list().getByText("Skip: chat without a project").click();
    await expect.poll(() => at(screen)).toMatch(/^\/draft/);
    expect(projectNow(screen)).toBe(scratch);
    await expect.element(button("Change the folder")).not.toBeInTheDocument();
  });

  it("does not ask from the page of a project", async () => {
    await using screen = await wholeApp(addressOf.project("work"), given);
    await button("New workflow").click();
    await expect.poll(() => at(screen)).toMatch(/^\/draft/);
    await expect.element(list()).not.toBeInTheDocument();
  });
});

describe("the folder of a new chat", () => {
  it.each([
    { width: 1440, height: 900 },
    { width: 1440, height: 544 },
    { width: 640, height: 900 },
  ])("is in sight at $width by $height, also with Workflow", async (size) => {
    using chat = newChatIn(PROJECT_ID);
    await using _ = await wholeApp(chat.address, { ...given, ...size });
    const folder = page.getByRole("main").getByText(/^\/workspace(\/render)?$/);
    await expect.element(folder).toBeInViewport({ ratio: 1 });
    await button("Workflow").click();
    await expect.element(page.getByText(/^Write your goal below/)).toBeVisible();
    await expect.element(folder).toBeInViewport({ ratio: 1 });
    await expect.element(button("Change the folder")).toBeInViewport({ ratio: 1 });
  });

  it("changes with its button, and Workflow stays chosen", async () => {
    using chat = newChatIn(PROJECT_ID);
    await using screen = await wholeApp(chat.address, given);
    await button("Workflow").click();
    await button("Change the folder").click();
    await page.getByRole("option", { name: /garden/ }).click();
    await expect.element(page.getByRole("main").getByText("/workspace/garden")).toBeVisible();
    expect(projectNow(screen)).toBe(garden);
    await expect.element(chosen("Workflow")).toBeVisible();
  });

  it("offers another folder in the same words as the question at “New chat”", async () => {
    using chat = newChatIn(PROJECT_ID);
    await using _ = await wholeApp(chat.address, given);
    await button("Change the folder").click();
    await expect.element(page.getByRole("option", { name: "Open another folder" })).toBeVisible();
    await expect.element(page.getByRole("option", { name: "Add project" })).not.toBeInTheDocument();
  });
});

describe("the head of a new workflow", () => {
  it.each([1440, 640])("asks what to build only once, at %i wide", async (width) => {
    using chat = newChatIn(PROJECT_ID);
    await using _ = await wholeApp(chat.address, { ...given, width });
    const heading = page.getByRole("heading", { name: /^What should we build/ });
    const seen = () => heading.element().firstElementChild!.getBoundingClientRect().width;
    await expect.element(heading).toBeVisible();
    expect(seen()).toBeGreaterThan(50);
    await button("Workflow").click();
    await expect.element(page.getByRole("heading", { name: "Start a workflow" })).toBeVisible();
    // It stays the name of the page for a screen reader. The project stands alone, without a gap.
    await expect.poll(seen).toBeLessThanOrEqual(1);
    const [project, middle] = [
      page.getByRole("combobox", { name: "render" }).element().getBoundingClientRect(),
      page.getByRole("heading", { name: "Start a workflow" }).element().getBoundingClientRect(),
    ];
    const centre = ({ left, right }: DOMRect) => (left + right) / 2;
    expect(Math.abs(centre(project) - centre(middle))).toBeLessThanOrEqual(2);
  });
});

describe("a high box over the message box", () => {
  const extraProjects = [
    { id: scratch, title: "scratch" },
    ...Array.from({ length: 12 }, (_, at) => ({
      id: ProjectId.make(`project-${at}`),
      title: `folder ${at}`,
    })),
  ];
  const lowest = (one: Element) => one.getBoundingClientRect().bottom;

  it.each(
    [900, 740, 700, 600, 544, 480].flatMap((height) => [
      { height, box: "the folders", projectId: scratch, line: "No project" },
      { height, box: "the note of the home folder", projectId: PROJECT_ID, line: /^\/workspace/ },
    ]),
  )("leaves the folder in sight at $height, with $box", async ({ height, projectId, line }) => {
    using chat = newChatIn(projectId);
    await using _ = await wholeApp(chat.address, { ...given, extraProjects, width: 1440, height });
    using _answer = answerRpc("combraton.getProject", () => Effect.promise(inHome));
    await button("Workflow").click();
    await expect.element(button("Open another folder")).toBeVisible();
    const bar = lowest(document.querySelector("main header")!);
    const shown = page.getByRole("main").getByText(line).last().element().getBoundingClientRect();
    expect(shown.top).toBeGreaterThanOrEqual(bar);
    const send = page.getByText("Draw the workflow", { exact: true }).element();
    expect(lowest(send)).toBeLessThanOrEqual(height);
  });
});

describe("Workflow in a chat without a project", () => {
  it.each([{ words: "" }, { words: "A page with the weather" }])(
    "asks for a folder, and goes on there with the words “$words”",
    async ({ words }) => {
      using chat = newChatIn(scratch);
      await using screen = await wholeApp(chat.address, given);
      await messageBox().click();
      if (words) await userEvent.keyboard(words);
      await button("Workflow").click();
      await expect.element(folders().getByText("Which folder is it for?")).toBeVisible();
      await expect.element(page.getByText(/^Write your goal below/)).not.toBeInTheDocument();
      await messageBox().click();
      await userEvent.keyboard("{Enter}");
      expect(projectNow(screen)).toBe(scratch);
      await folders()
        .getByRole("button", { name: /^garden/ })
        .click();
      await expect.element(page.getByText(/^Write your goal below/)).toBeVisible();
      await expect.element(chosen("Workflow")).toBeVisible();
      expect(projectNow(screen)).toBe(garden);
      expect(messageBox().element().textContent.trim()).toBe(words);
    },
  );
});

describe("Workflow in the home folder", () => {
  it("says so at once, and its button opens a folder with the keyboard alone", async () => {
    using chat = newChatIn(PROJECT_ID);
    await using _ = await wholeApp(chat.address, given);
    using _answer = answerRpc("combraton.getProject", () => Effect.promise(inHome));
    await button("Workflow").click();
    const note = page.getByRole("alert");
    await expect
      .element(note)
      .toMatchTextContent(
        "~ is your home folder and not one project, so a run cannot work in it. Open the folder of your project instead.",
      );
    await expect
      .element(note.getByText("What you began here stays in this project."))
      .toBeVisible();
    expect(document.body.textContent).not.toContain("git init");
    const open = button("Open another folder");
    // The keyboard is at the choice below the message box, and the note stands above that box.
    for (let press = 0; press < 40 && document.activeElement !== open.element(); press++) {
      await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    }
    await expect.element(open).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(list()).toBeVisible();
    // The first press leads back to all commands, as in every list of this window.
    await userEvent.keyboard("{Escape}");
    await expect.element(list().getByText("Close", { exact: true })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(list()).not.toBeInTheDocument();
    await expect.element(messageBox()).toHaveFocus();
  });
});
