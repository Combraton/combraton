// What was chosen and typed above a message box goes with its chat: away, or to another computer.
import "../index.css";

import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import {
  EnvironmentId,
  ProjectId,
  type ScopedProjectRef,
  type ScopedThreadRef,
  ThreadId,
} from "@combraton-base/contracts";
import { projectId } from "@combraton/web/examples/story.ts";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { discardComposerDraft } from "../lib/discardComposerDraft";
import { forgetBoxesOf } from "./forgetBoxesOf";
import { changeBox, forgetBox, forgetBoxesOn, useBox } from "./startBoxes";
import { Boxes, firstQuestion, usual } from "./startBoxesExample";
import { places } from "./unsavedPlaces";

const [here, far] = [EnvironmentId.make("here"), EnvironmentId.make("far")];
const store = useComposerDraftStore.getState();
const projectOf = (computer: EnvironmentId, id: string) =>
  scopeProjectRef(computer, ProjectId.make(id));
const chatOf = (computer: EnvironmentId, id: string) => scopeThreadRef(computer, ThreadId.make(id));

function newChat(project: ScopedProjectRef, id: string) {
  store.setProjectDraftThreadId(project, DraftId.make(id));
  return chatNow(id);
}
function chatNow(id: string) {
  const { environmentId, threadId } = store.getDraftSession(DraftId.make(id))!;
  return scopeThreadRef(environmentId, threadId);
}

// Chooses Workflow and a template there, and answers its first question.
async function answerAt(chat: ScopedThreadRef) {
  await page.viewport(1440, 900);
  changeBox(scopedThreadKey(chat), { kind: "workflow" });
  await using _screen = await render(<Boxes boxKey={scopedThreadKey(chat)} goal="" />);
  await page.getByRole("radio", { name: usual }).click({ force: true });
  await firstQuestion().fill("A status page");
  await expect.poll(places).not.toEqual([]);
}

function Kind({ chat }: { readonly chat: ScopedThreadRef }) {
  return <p>It starts: {useBox(scopedThreadKey(chat))[0].kind}</p>;
}

// What stands above the box of this chat now.
async function seeAt(chat: ScopedThreadRef, isAnswered: boolean) {
  await using _screen = await render(
    <>
      <Kind chat={chat} />
      <Boxes boxKey={scopedThreadKey(chat)} goal="" />
    </>,
  );
  const kind = isAnswered ? "workflow" : "agent";
  await expect.element(page.getByText(`It starts: ${kind}`)).toBeVisible();
  if (isAnswered) await expect.element(firstQuestion()).toHaveValue("A status page");
  else await expect.element(page.getByRole("radio", { name: "Draw it for me" })).toBeChecked();
}

it("forgets the answers of a chat that is deleted", async () => {
  const chat = chatOf(here, "chat:deleted");
  await answerAt(chat);
  await seeAt(chat, true);
  forgetBox(chat);
  expect(places()).toEqual([]);
  await seeAt(chat, false);
});

it("forgets those of all chats of a project that is removed, and of no other", async () => {
  const old = chatOf(here, "chat:of-gone");
  const gone = [old, newChat(projectOf(here, "gone"), "draft:gone")];
  // The same project has the same id on another computer.
  const stay = [
    newChat(projectOf(here, "stays"), "draft:stays"),
    newChat(projectOf(far, "gone"), "draft:far"),
  ];
  for (const chat of [...gone, ...stay]) await answerAt(chat);
  forgetBoxesOf(projectOf(here, "gone"), [{ environmentId: here, id: old.threadId }]);
  for (const chat of gone) await seeAt(chat, false);
  for (const chat of stay) await seeAt(chat, true);
  for (const chat of stay) forgetBox(chat);
  expect(places()).toEqual([]);
});

it("forgets those of all chats of a computer that is removed", async () => {
  const [gone, stays] = [chatOf(far, "chat:one"), chatOf(here, "chat:one")];
  await answerAt(gone);
  await answerAt(stays);
  forgetBoxesOn(far);
  await seeAt(gone, false);
  await seeAt(stays, true);
  forgetBoxesOn(here);
  expect(places()).toEqual([]);
});

it("takes the choice and the answers along when a new chat goes to another computer", async () => {
  const before = newChat(projectOf(far, "moves"), "draft:moves");
  const draftId = DraftId.make("draft:moves");
  store.setPrompt(draftId, "A status page");
  await answerAt(before);
  store.setDraftThreadContext(draftId, { projectRef: projectOf(here, "moves") });
  const after = chatNow("draft:moves");
  expect(after).toEqual(chatOf(here, before.threadId));
  await seeAt(after, true);
  await seeAt(before, false);
  // It is there after a restart too, under the new name only.
  const kept = [before, after].map((chat) =>
    localStorage.getItem(`combraton.start ${scopedThreadKey(chat)}`),
  );
  expect(kept).toEqual([null, '{"replaces":null}']);
  // The project it came from can go now.
  forgetBoxesOf(projectOf(far, "moves"));
  await seeAt(after, true);
  forgetBoxesOf(projectOf(here, "moves"));
  expect(places()).toEqual([]);
});

it("forgets those of a new chat that was discarded, once nobody can undo it", async () => {
  const project = projectOf(here, projectId);
  const draftId = DraftId.make("draft:discarded");
  await answerAt(newChat(project, "draft:discarded"));
  discardComposerDraft(draftId);
  expect(places()).not.toEqual([]);
  // To discard it once more ends the time in which the first one can be undone.
  store.setProjectDraftThreadId(project, draftId);
  discardComposerDraft(draftId);
  expect(places()).toEqual([]);
});
