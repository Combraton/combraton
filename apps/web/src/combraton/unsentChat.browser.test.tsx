// A chat that nobody has sent yet, in the sidebar by project.
import "../index.css";

import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { ProjectId, ThreadId } from "@combraton-base/contracts";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import * as example from "./sidebarExample";
import { openSidebar, rowOf } from "./sidebarScreen";

const words = "Say in the readme how a parcel without a stamp is found again";

/** Words that wait in the message box of a new chat. The store is as before at the end. */
function unsentWords(): Disposable {
  const before = useComposerDraftStore.getState();
  const draftId = DraftId.make("unsent");
  const project = scopeProjectRef(example.chats[0]!.environmentId, ProjectId.make("parcelbay"));
  before.setProjectDraftThreadId(project, draftId, { threadId: ThreadId.make("unsent-chat") });
  before.setPrompt(draftId, words);
  return { [Symbol.dispose]: () => useComposerDraftStore.setState(before, true) };
}

it("has the shape of the other rows, and says that it is not sent and where it belongs", async () => {
  using _words = unsentWords();
  await using screen = await openSidebar();
  const row = screen.getByTestId("sidebar-draft-row");
  await expect.element(row).toHaveAccessibleName(`${words}, Unsent draft, parcelbay`);
  expect(row.element().textContent).toMatch(/found againUnsent draft·parcelbay$/);
  const left = (text: string) =>
    page.getByText(text).first().element().getBoundingClientRect().left;
  await expect.element(rowOf(screen, "Shorten the readme")).toBeVisible();
  expect(left(words)).toBe(left("Shorten the readme"));
  // The headings part the list, so no line is needed below it.
  await expect.element(screen.getByTestId("sidebar-draft-divider")).not.toBeInTheDocument();
});

it("shows long words on two lines, and can be thrown away", async () => {
  using _words = unsentWords();
  await using screen = await openSidebar();
  const row = screen.getByTestId("sidebar-draft-row");
  const name = row.getByText(words);
  await expect.element(name).toBeVisible();
  const { height } = name.element().getBoundingClientRect();
  const line = Number.parseFloat(getComputedStyle(name.element()).lineHeight);
  expect(Math.round(height / line)).toBe(2);
  await row.hover();
  await row.getByRole("button", { name: "Discard draft" }).click();
  await expect.element(row).not.toBeInTheDocument();
});
