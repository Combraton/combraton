// A comment stays with its step and with the person who writes it, whatever happens to the change.
import "../index.css";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { useComposerDraftStore } from "../composerDraftStore";
import { asksBeforeClose, files, patchOf, showChanges } from "./lineCommentsExample";
import { sectionOf } from "./stepMessage";

const words = "Say why this is new.";
const withoutQueue = files.slice(1);
const movedDown = [
  {
    path: "src/queue.ts",
    how: "changed" as const,
    patch: patchOf(
      "src/queue.ts",
      "@@ -1,2 +1,5 @@\n+zero\n+half\n one\n-old line\n+new line\n+last line\n",
    ),
  },
];
const add = "{ControlOrMeta>}{Enter}{/ControlOrMeta}";
const store = () => useComposerDraftStore.getState();

async function begun() {
  const all = await showChanges();
  await all.screen.getByText("new line").click();
  await userEvent.fill(all.screen.getByRole("textbox"), words);
  return all;
}

const boxOf = (screen: Awaited<ReturnType<typeof begun>>["screen"]) =>
  screen.getByRole("region", { name: "Your comment on src/queue.ts, line +2" });

describe('after "Redo" gave the step a new chat', () => {
  it("a begun comment stands on its line, and goes into the new chat", async () => {
    const { screen: shown, change, waiting, waitingIn, threadRefOf } = await begun();
    await using screen = shown;
    await change(files, { chat: 2 });
    await expect.element(screen.getByRole("textbox", { name: /\+2/ })).toHaveValue(words);
    await screen.getByRole("button", { name: "Comment", exact: true }).click();
    await expect.poll(() => waitingIn(2)).toEqual([["src/queue.ts", "+2", words]]);
    expect(waiting()).toEqual([]);
    expect(asksBeforeClose()).toBe(false);
    // It says that it was added there, and not in the chat in which it was begun.
    const { threadId } = threadRefOf(2);
    const [added] = store().getComposerDraft(threadRefOf(2))!.reviewComments;
    expect(added?.sectionId).toMatch(new RegExp(`^changes:${threadId} `));
  });

  it("a comment that is pasted into the message counts, wherever it was added", async () => {
    const { screen: shown, change, waiting, threadRefOf } = await begun();
    await using screen = shown;
    await userEvent.keyboard(add);
    await expect.poll(waiting).toHaveLength(1);
    const [comment] = store().getComposerDraft(threadRefOf(1))!.reviewComments;
    store().removeReviewComment(threadRefOf(1), comment!.id);
    await change(files, { chat: 2 });
    await expect.element(screen.getByText(/in your message/)).not.toBeInTheDocument();
    store().addReviewComment(threadRefOf(2), comment!);
    await expect.element(screen.getByText("1 comment waits in your message.")).toBeVisible();
  });

  it("an added comment moves once into the message of the new chat, with the words there", async () => {
    const { screen: shown, change, waiting, waitingIn, threadRefOf } = await begun();
    await using screen = shown;
    await userEvent.keyboard(add);
    await expect.poll(waiting).toHaveLength(1);
    store().setPrompt(
      threadRefOf(1),
      `Please. ${store().getComposerDraft(threadRefOf(1))?.prompt}`,
    );
    // The screen was away meanwhile.
    await change(null);
    await change(files, { chat: 2 });
    await expect.element(screen.getByText("1 comment waits in your message.")).toBeVisible();
    expect(waitingIn(2)).toEqual([["src/queue.ts", "+2", words]]);
    expect(waiting()).toEqual([]);
    expect(store().getComposerDraft(threadRefOf(2))?.prompt).toMatch(/^Please\. /);
    expect(store().getComposerDraft(threadRefOf(1))?.prompt ?? "").toBe("");
  });

  it("an added comment joins what stands in the new message, and the old words stay", async () => {
    const { screen: shown, change, waiting, waitingIn, threadRefOf } = await begun();
    await using _screen = shown;
    await userEvent.keyboard(add);
    await expect.poll(waiting).toHaveLength(1);
    store().setPrompt(
      threadRefOf(1),
      `Please. ${store().getComposerDraft(threadRefOf(1))?.prompt}`,
    );
    store().setPrompt(threadRefOf(2), "Begun here.");
    await change(files, { chat: 2 });
    await expect.poll(() => waitingIn(2)).toEqual([["src/queue.ts", "+2", words]]);
    expect(waiting()).toEqual([]);
    expect(store().getComposerDraft(threadRefOf(2))?.prompt).toMatch(/^Begun here\..+/);
    expect(store().getComposerDraft(threadRefOf(1))?.prompt.trim()).toBe("Please.");
  });

  it("nothing moves while no message can be sent, and nothing of another step", async () => {
    const { screen: shown, change, waiting, waitingIn, threadRefOf } = await begun();
    await using screen = shown;
    await userEvent.keyboard(add);
    await expect.poll(waiting).toHaveLength(1);
    const [comment] = store().getComposerDraft(threadRefOf(1))!.reviewComments;
    store().addReviewComment(threadRefOf(1), {
      ...comment!,
      id: "of-another",
      sectionId: sectionOf("run-0:build", threadRefOf(1).threadId),
      text: "Of another step.",
    });
    await change(files, { chat: 2, canSend: false });
    await expect.element(screen.getByText("Only to read")).toBeVisible();
    expect(waiting()).toHaveLength(2);
    // Something stands in the new message, so that only the comments of this step go there.
    store().setPrompt(threadRefOf(2), "Begun here.");
    await change(files, { chat: 2 });
    await expect.poll(() => waitingIn(2)).toEqual([["src/queue.ts", "+2", words]]);
    expect(waiting()).toEqual([["src/queue.ts", "+2", "Of another step."]]);
  });
});

describe("who is typing when the change becomes another one", () => {
  it("goes on in the box, and then in the field again", async () => {
    const { screen: shown, change, waiting } = await begun();
    await using screen = shown;
    await change(withoutQueue);
    await expect.element(boxOf(screen).getByRole("textbox")).toHaveFocus();
    await userEvent.keyboard(" Really");
    await expect.element(boxOf(screen).getByRole("textbox")).toHaveValue(`${words} Really`);
    await change(movedDown);
    const field = screen.getByRole("textbox", { name: /\+4/ });
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard(", why?");
    await expect.element(field).toHaveValue(`${words} Really, why?`);
    await userEvent.keyboard(add);
    await expect.poll(waiting).toEqual([["src/queue.ts", "+4", `${words} Really, why?`]]);
  });

  it("sees the field also when its line comes back far down in a long file", async () => {
    const lines = Array.from({ length: 200 }, (_, line) => `+line ${line + 1} of it\n`).join("");
    const long = [
      { path: "long.ts", how: "added", patch: patchOf("long.ts", `@@ -0,0 +1,200 @@\n${lines}`) },
    ] as const;
    const all = await showChanges({ first: long });
    await using screen = all.screen;
    await screen.getByText("line 3 of it", { exact: true }).click();
    await userEvent.fill(screen.getByRole("textbox"), words);
    await all.change(withoutQueue);
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
    const above = Array.from({ length: 150 }, (_, line) => `+before ${line + 1}\n`).join("");
    const patch = patchOf("long.ts", `@@ -0,0 +1,350 @@\n${above}${lines}`);
    await all.change([{ ...long[0], patch }]);
    const field = screen.getByRole("textbox", { name: /\+153/ });
    await expect.element(field).toHaveFocus();
    await expect.element(field).toBeInViewport();
    await userEvent.keyboard(add);
    await expect.poll(all.waiting).toEqual([["long.ts", "+153", words]]);
  });

  it.each(["a button", "nothing"])(
    "keeps the keyboard where it is after a click on %s",
    async (on) => {
      const { screen: shown, change } = await begun();
      await using screen = shown;
      const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
      if (on === "a button") await elsewhere.click();
      else await screen.getByText(/^Click a line, or press Enter/).click();
      const isTyping = () => document.activeElement instanceof HTMLTextAreaElement;
      await expect.poll(isTyping).toBe(false);
      await change(withoutQueue);
      await expect.element(boxOf(screen).getByRole("textbox")).toHaveValue(words);
      expect(isTyping()).toBe(false);
      await change(files);
      await expect.element(screen.getByRole("textbox", { name: /\+2/ })).toHaveValue(words);
      if (on === "a button") await expect.element(elsewhere).toHaveFocus();
      expect(isTyping()).toBe(false);
      await screen.getByRole("button", { name: "Cancel" }).click();
    },
  );
});

it("marks the line on which the comment stands now", async () => {
  const { screen: shown, change } = await begun();
  await using screen = shown;
  const marked = () =>
    [...document.querySelectorAll("diffs-container")].flatMap((one) =>
      [...(one.shadowRoot?.querySelectorAll("[data-selected-line][data-line]") ?? [])].map((line) =>
        line.textContent?.trim(),
      ),
    );
  await expect.poll(marked).toEqual(["new line"]);
  await change(movedDown);
  await expect.element(screen.getByRole("textbox", { name: /\+4/ })).toBeVisible();
  await expect.poll(marked).toEqual(["new line"]);
  await screen.getByRole("button", { name: "Cancel" }).click();
});

it("shows a begun comment above while another one has the open field", async () => {
  const { screen: shown, change, waiting } = await begun();
  await using screen = shown;
  await change(withoutQueue);
  await screen.getByText("a table").click();
  await userEvent.fill(screen.getByRole("textbox", { name: /^Comment on lines/ }), "Another.");
  await change([...movedDown, ...withoutQueue]);
  const box = screen.getByRole("region", { name: "Your comment on src/queue.ts, line +4" });
  await expect.element(box.getByRole("textbox")).toHaveValue(words);
  await expect
    .element(box.getByText(/It stands here while another comment is open\./))
    .toBeVisible();
  await box.getByRole("button", { name: "Comment" }).click();
  await expect.poll(waiting).toEqual([["src/queue.ts", "+4", words]]);
  await screen.getByRole("button", { name: "Cancel" }).click();
  expect(asksBeforeClose()).toBe(false);
});

it("says that a comment waits also where the change shows no file", async () => {
  const { screen: shown, change, opened } = await begun();
  await using screen = shown;
  await change([]);
  await boxOf(screen).getByRole("button", { name: "Comment" }).click();
  await expect.element(screen.getByText("1 comment waits in your message.")).toBeVisible();
  await expect.element(screen.getByText(/^Click a line/)).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Go to the message" }).click();
  expect(opened).toEqual(["chat"]);
});

it("keeps the box that was emptied to write anew, until it is thrown away", async () => {
  const { screen: shown, change } = await begun();
  await using screen = shown;
  await change(withoutQueue);
  const box = boxOf(screen);
  await userEvent.clear(box.getByRole("textbox"));
  await change(withoutQueue.slice(1));
  await expect.element(box.getByRole("textbox")).toHaveFocus();
  await userEvent.keyboard("Anew.");
  await expect.element(box.getByRole("textbox")).toHaveValue("Anew.");
  await box.getByRole("button", { name: "Discard" }).click();
  await expect.element(box).not.toBeInTheDocument();
  expect(asksBeforeClose()).toBe(false);
});
