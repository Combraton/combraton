// What holds back a close on the way to a template and to new work, and what lets go of it.
import "../index.css";

import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@combraton-base/contracts";
import { CallError } from "@combraton/drawing/views";
import { type Calls, CallsContext, HostContext, useStart } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { projectId } from "@combraton/web/examples/story.ts";
import { StartPanel } from "@combraton/web/start-panel";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { COMPOSER_DRAFT_STORAGE_KEY, DraftId, useComposerDraftStore } from "../composerDraftStore";
import { discardComposerDraft } from "../lib/discardComposerDraft";
import { changeBox, forgetBox, forgetBoxesOf } from "./startBoxes";
import { button, nameField, openTemplates, question } from "./templatesExample";
import { isHeldBack, places } from "./unsavedPlaces";

const usual = "Build, then review";
const firstQuestion = () => page.getByRole("textbox", { name: "What should be built?" });

it("names a template with changes by its name now, until they are taken back or left", async () => {
  await using _place = await openTemplates("templates", "build-then-review");
  await expect.element(nameField()).toHaveValue(`${usual} (yours)`);
  expect(places()).toEqual([]);
  await nameField().fill("Mine");
  await expect.poll(places).toEqual(["The template “Mine”"]);
  expect(isHeldBack()).toBe(true);
  await nameField().fill(`${usual} (yours)`);
  await expect.poll(places).toEqual([]);
  expect(isHeldBack()).toBe(false);
  await nameField().fill("Ours");
  await expect.poll(places).toEqual(["The template “Ours”"]);
  await button("Cancel").click();
  await question().getByRole("button", { name: "Leave without saving" }).click();
  await expect.poll(places).toEqual([]);
});

it("names the words for a new template, also after the dialog was closed", async () => {
  await using _place = await openTemplates("templates", null, { projectId });
  const words = page.getByRole("textbox", { name: /^What is the template for/ });
  await button("New template").click();
  await button("Describe it").click();
  await words.fill("Fix a bug");
  await expect.poll(places).toEqual(["A new template in Fernpost"]);
  await button("Close").click();
  expect(places()).toEqual(["A new template in Fernpost"]);
  await button("New template").click();
  await button("Describe it").click();
  await expect.element(words).toHaveValue("Fix a bug");
  await words.fill(" ");
  await expect.element(words).toHaveValue(" ");
  await expect.poll(places).toEqual([]);
});

it("names the answers for a template until its drawing is made", async () => {
  await using _place = await openTemplates("templates", null, { projectId });
  const place = `Your answers for “${usual}” in Fernpost`;
  await button(`Use ${usual}`).click();
  await firstQuestion().fill("A status page");
  await expect.poll(places).toEqual([place]);
  await button("Cancel").click();
  expect(places()).toEqual([place]);
  await button(`Use ${usual}`).click();
  await page.getByRole("textbox", { name: "Which command proves it?" }).fill("make");
  await button("Show the drawing").click();
  await expect.poll(places).toEqual([]);
});

// Two message boxes, as the app keeps them in one component.
function Boxes({
  boxKey,
  goal,
  listTemplates = callsOf("start").listTemplates,
}: {
  readonly boxKey: string;
  readonly goal: string;
  readonly listTemplates?: Calls["listTemplates"];
}) {
  const createWork = async () => ({ workId: "made" });
  const calls: Calls = { ...callsOf("start"), createWork, listTemplates };
  const host = fakeHost(() => undefined);
  const start = useStart({ boxKey, createWork, agents: host.agents, projectId, chatId: null });
  const send = () => void start.draw({ goal: "", onlyText: true });
  return (
    <HostContext value={host}>
      <CallsContext value={calls}>
        <StartPanel projectId={projectId} start={start} onDraw={send} goalSoFar={() => goal} />
      </CallsContext>
    </HostContext>
  );
}

it("names the answers above a message box, but not the goal that came from the box", async () => {
  const place = "Your answers for a template above the message box";
  await page.viewport(1440, 900);
  const box = (boxKey: string) => <Boxes boxKey={boxKey} goal="A status page" />;
  const screen = await render(box("one"));
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await expect.element(firstQuestion()).toHaveValue("A status page");
  expect(places()).toEqual([]);
  const command = page.getByRole("textbox", { name: "Which command proves it?" });
  await command.fill("make");
  await expect.poll(places).toEqual([place]);
  // They are still there after a look at another way, and in another chat.
  await button("Cancel the template").click();
  expect(places()).toEqual([place]);
  await screen.rerender(box("two"));
  expect(places()).toEqual([place]);
  // Also after the person was on another page of the app.
  await screen.unmount();
  expect(places()).toEqual([place]);
  await using _again = await render(box("one"));
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await expect.element(command).toHaveValue("make");
  await button("Show the drawing").click();
  await expect.poll(places).toEqual([]);
  // The next work begins with the box as it was at first.
  await expect.element(command).not.toBeInTheDocument();
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await expect.element(command).toHaveValue("");
});

it("forgets the answers of a chat that is deleted", async () => {
  await page.viewport(1440, 900);
  const chat = scopeThreadRef(EnvironmentId.make("here"), ThreadId.make("chat:deleted"));
  const box = <Boxes boxKey={scopedThreadKey(chat)} goal="" />;
  const screen = await render(box);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await firstQuestion().fill("A status page");
  await expect.poll(places).not.toEqual([]);
  await screen.unmount();
  forgetBox(chat);
  expect(places()).toEqual([]);
  await using _again = await render(box);
  await expect.element(page.getByRole("radio", { name: "Draw it for me" })).toBeChecked();
});

it("forgets the answers of all chats of a project that is removed, and of no other", async () => {
  await page.viewport(1440, 900);
  const here = EnvironmentId.make("here");
  const [gone, stays] = ["gone", "stays"].map((id) => scopeProjectRef(here, ProjectId.make(id)));
  const old = scopeThreadRef(here, ThreadId.make("chat:of-gone"));
  const store = useComposerDraftStore.getState();
  const newChat = (project: typeof gone, draftId: DraftId) => {
    store.setProjectDraftThreadId(project!, draftId);
    return scopeThreadRef(here, store.getDraftSession(draftId)!.threadId);
  };
  const other = newChat(stays, DraftId.make("draft:stays"));
  for (const chat of [old, newChat(gone, DraftId.make("draft:gone")), other]) {
    const screen = await render(<Boxes boxKey={scopedThreadKey(chat)} goal="" />);
    await page.getByRole("radio", { name: usual }).click({ force: true });
    await firstQuestion().fill("A status page");
    await expect.poll(places).not.toEqual([]);
    await screen.unmount();
  }
  forgetBoxesOf(gone!, [{ environmentId: here, id: old.threadId }]);
  expect(places()).toHaveLength(1);
  forgetBoxesOf(stays!);
  expect(places()).toEqual([]);
});

it("forgets the answers of a new chat that was discarded, once nobody can undo it", async () => {
  await page.viewport(1440, 900);
  const project = scopeProjectRef(EnvironmentId.make("here"), ProjectId.make(projectId));
  const draftId = DraftId.make("draft:discarded");
  const store = useComposerDraftStore.getState();
  store.setProjectDraftThreadId(project, draftId);
  const { environmentId, threadId } = store.getDraftSession(draftId)!;
  const boxKey = scopedThreadKey(scopeThreadRef(environmentId, threadId));
  await using _screen = await render(<Boxes boxKey={boxKey} goal="" />);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await firstQuestion().fill("A status page");
  await expect.poll(places).not.toEqual([]);
  discardComposerDraft(draftId);
  expect(places()).not.toEqual([]);
  // To discard it once more ends the time in which the first one can be undone.
  store.setProjectDraftThreadId(project, draftId);
  discardComposerDraft(draftId);
  expect(places()).toEqual([]);
});

it("goes back to the agent when the chosen template was removed meanwhile", async () => {
  await page.viewport(1440, 900);
  const screen = await render(<Boxes boxKey="removed" goal="" />);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await firstQuestion().fill("A status page");
  await expect.poll(places).not.toEqual([]);
  await screen.unmount();
  const none: Calls["listTemplates"] = async () => ({ templates: [], broken: [] });
  await using _again = await render(<Boxes boxKey="removed" goal="" listTemplates={none} />);
  await expect.element(page.getByRole("radio", { name: "Draw it for me" })).toBeChecked();
  await expect.element(page.getByText(/^Write your goal below\./)).toBeVisible();
  expect(places()).toEqual([]);
});

it("keeps the chosen template and its answers when the list cannot be loaded", async () => {
  await page.viewport(1440, 900);
  const screen = await render(<Boxes boxKey="offline" goal="" />);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await firstQuestion().fill("A status page");
  await screen.unmount();
  const reason = {
    reason: "notNow",
    message: "It is not there.",
    nextAction: "Try again.",
  } as const;
  const listTemplates = () => Promise.reject(new CallError(reason));
  const without = await render(<Boxes boxKey="offline" goal="" listTemplates={listTemplates} />);
  await expect.element(page.getByText("It is not there.")).toBeVisible();
  await without.unmount();
  await using _again = await render(<Boxes boxKey="offline" goal="" />);
  await expect.element(firstQuestion()).toHaveValue("A status page");
  await firstQuestion().fill("");
  await expect.poll(places).toEqual([]);
});

it("takes the goal that stands in the message box now, and no older one", async () => {
  await page.viewport(1440, 900);
  await using screen = await render(<Boxes boxKey="goals" goal="Goal of draft 1" />);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await expect.element(firstQuestion()).toHaveValue("Goal of draft 1");
  await page.getByRole("button", { name: "Cancel the template" }).click();
  await screen.rerender(<Boxes boxKey="goals" goal="Goal of draft 2" />);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await expect.element(firstQuestion()).toHaveValue("Goal of draft 2");
});

it("does not ask for a changed goal, because the app has it after a restart", async () => {
  const boxKey = "here:changed-goal";
  const from = { kind: "agent", agent: "codex", model: null } as const;
  const old = { workId: "edit", projectId, title: "Retry", goal: "Retry them", seen: 3, from };
  useComposerDraftStore.getState().setPrompt(parseScopedThreadKey(boxKey)!, "Retry them twice");
  changeBox(boxKey, { kind: "workflow", replaces: old });
  await expect
    .poll(() => localStorage.getItem(COMPOSER_DRAFT_STORAGE_KEY))
    .toContain("Retry them twice");
  expect(localStorage.getItem(`combraton.start ${boxKey}`)).toContain('"workId":"edit"');
  expect(places()).toEqual([]);
});
