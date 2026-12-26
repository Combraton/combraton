// A chat that nobody has sent yet, in the sidebar by project.
import "../index.css";

import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { ProjectId, ThreadId } from "@combraton-base/contracts";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { SidebarDraftBlock } from "../components/sidebar/SidebarDraftBlock";
import { DEFAULT_SIDEBAR_ROW_LAYOUT } from "../components/sidebar/sidebarRowLayout";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import * as example from "./sidebarExample";
import { openSidebar, rowOf } from "./sidebarScreen";

const words = "Say in the readme how a parcel without a stamp is found again";

const draftId = DraftId.make("unsent");

/** Words that wait in the message box of a new chat. The store is as before at the end. */
function unsentWords(text = words): Disposable {
  const before = useComposerDraftStore.getState();
  const project = scopeProjectRef(example.chats[0]!.environmentId, ProjectId.make("parcelbay"));
  before.setProjectDraftThreadId(project, draftId, { threadId: ThreadId.make("unsent-chat") });
  before.setPrompt(draftId, text);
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

it("begins words from right to left at the right", async () => {
  const arabic = "أضف البومة إلى قائمة الطيور";
  using _words = unsentWords(arabic);
  await using screen = await openSidebar();
  const name = screen.getByTestId("sidebar-draft-row").getByText(arabic);
  await expect.element(name).toBeVisible();
  const text = document.createRange();
  text.selectNodeContents(name.element());
  const end = (box: DOMRect) => Math.round(box.right);
  expect(end(text.getBoundingClientRect())).toBe(end(name.element().getBoundingClientRect()));
});

it("gives its words the whole width, also while the button to throw it away is there", async () => {
  using _words = unsentWords();
  await using screen = await openSidebar();
  const row = screen.getByTestId("sidebar-draft-row");
  const width = () => row.getByText(words).element().getBoundingClientRect().width;
  await expect.element(row).toBeVisible();
  const line = row.getByText("Unsent draft").element().closest("div")!;
  expect(width()).toBe(line.getBoundingClientRect().width);
  await row.hover();
  await expect
    .element(row.getByRole("button", { name: "Discard draft" }))
    .toHaveStyle("opacity: 1");
  expect(width()).toBe(line.getBoundingClientRect().width);
});

it("shows its number on a solid ground, as the words go on behind it", async () => {
  using _words = unsentWords();
  await using screen = await render(
    <ul style={{ width: 240 }}>
      <SidebarDraftBlock
        byProject
        draftIds={[draftId]}
        routeDraftComposer={null}
        routeDraftId={null}
        terminalLabels={new Map()}
        jumpLabelByDraftId={new Map([[draftId, "⌘1"]])}
        projectByKey={new Map()}
        projectDisplayNameByKey={new Map()}
        layout={DEFAULT_SIDEBAR_ROW_LAYOUT}
        onNavigateToDraft={() => {}}
        onDraftContextMenu={() => {}}
        onFileDropDraft={() => {}}
      />
    </ul>,
  );
  const number = screen.getByText("⌘1");
  await expect.element(number).toBeVisible();
  const ground = getComputedStyle(number.element().parentElement!).backgroundColor;
  expect(ground).toBe("rgb(255, 255, 255)");
});
