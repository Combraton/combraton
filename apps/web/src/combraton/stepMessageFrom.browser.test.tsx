// Out of which chats a message moves into the new chat of a step, and out of which it never does.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import { RegistryContext } from "@effect/atom-react";
import { StrictMode } from "react";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { useComposerDraftStore } from "../composerDraftStore";
import { reviewCommentContextRecord, reviewCommentFromRecord } from "../lib/composerContextRecords";
import type { ReviewCommentContext } from "../reviewCommentContext";
import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import { registryWith } from "./sidebarExample";
import { sectionOf, useStepMessage } from "./stepMessage";

const step = "run-1:build";
const store = () => useComposerDraftStore.getState();

const commentIn = (chat: ScopedThreadRef, text: string): ReviewCommentContext => ({
  id: text,
  sectionId: sectionOf(step, chat.threadId),
  sectionTitle: "Changes of this step",
  filePath: "src/queue.ts",
  startIndex: 0,
  endIndex: 0,
  rangeLabel: "+1",
  text,
  diff: "@@ -0,0 +1 @@\n+a\n",
});

// What the message box makes of a comment that is pasted into it.
const pasted = (comment: ReviewCommentContext) =>
  reviewCommentFromRecord(reviewCommentContextRecord(comment));

function write(chat: ScopedThreadRef, words: string, ...comments: readonly ReviewCommentContext[]) {
  store().setPrompt(chat, words);
  for (const comment of comments) store().addReviewComment(chat, comment);
}

/** The words of a message without the marks of its comments, and the comments themselves. */
const messageIn = (chat: ScopedThreadRef) => {
  const { prompt = "", reviewComments = [] } = store().getComposerDraft(chat) ?? {};
  return [prompt.replace(/\[.*?\]\(.*?\)/g, "").trim(), ...reviewComments.map(({ text }) => text)];
};
const empty = [""];

const Step = ({ chat, of }: { readonly chat: ScopedThreadRef; readonly of: string | null }) => {
  useStepMessage(chat, of);
  return null;
};

// What was seen is kept for each server, so on a new one nothing was seen, as after a reload.
let servers = 0;

/** Three chats of the step, and a normal one. `open` puts the step on the screen anew. */
async function chats() {
  useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
  const here = EnvironmentId.make(`server-${(servers += 1)}`);
  const refOf = (id: string) => scopeThreadRef(here, ThreadId.make(id));
  const [first, second, third, normal] = [
    refOf("chat:1"),
    refOf("chat:2"),
    refOf("chat:3"),
    refOf("chat:normal"),
  ];
  const registry = registryWith((seed) =>
    [first, second, third, normal].map((chat) =>
      seed(
        environmentThreadShells.threadShellAtom(chat),
        makeThreadFixture({ environmentId: here, id: chat.threadId }),
      ),
    ),
  );
  const screen = await render(null);
  const open = async (chat: ScopedThreadRef, of: string | null = step) => {
    await screen.rerender(null);
    await screen.rerender(
      <StrictMode>
        <RegistryContext value={registry}>
          <Step chat={chat} of={of} />
        </RegistryContext>
      </StrictMode>,
    );
  };
  return { first, second, third, normal, screen, open };
}

describe("a comment that was copied into another chat", () => {
  it.each(["the step was seen before", "nothing was seen, as after a reload"])(
    "leaves a normal chat as it is when %s",
    async (when) => {
      const { first, second, normal, screen, open } = await chats();
      await using _screen = screen;
      if (when === "the step was seen before") await open(first);
      write(normal, "Words for another agent.", pasted(commentIn(first, "Why?")));
      await open(first);
      await open(second);
      expect(messageIn(normal)).toEqual(["Words for another agent.", "Why?"]);
      expect(messageIn(first)).toEqual(empty);
      expect(messageIn(second)).toEqual(empty);
    },
  );

  it("leaves the same step on the other path as it is", async () => {
    const { first, second, normal: onOtherPath, screen, open } = await chats();
    await using _screen = screen;
    await open(first);
    await open(onOtherPath, "run-2:build");
    write(onOtherPath, "For the new path.", pasted(commentIn(first, "Why?")));
    await open(first);
    await open(second);
    await open(onOtherPath, "run-2:build");
    expect(messageIn(onOtherPath)).toEqual(["For the new path.", "Why?"]);
    expect(messageIn(second)).toEqual(empty);
  });

  it("does not leave its chat when words stand in the message of the step", async () => {
    const { first, normal, screen, open } = await chats();
    await using _screen = screen;
    write(normal, "Words for another agent.", pasted(commentIn(first, "Why?")));
    write(first, "Begun here.");
    await open(first);
    expect(messageIn(normal)).toEqual(["Words for another agent.", "Why?"]);
    expect(messageIn(first)).toEqual(["Begun here."]);
  });

  it("goes along once it stands in the message of the step again", async () => {
    const { first, second, third, screen, open } = await chats();
    await using _screen = screen;
    // Copied out of the first chat, and pasted into the second.
    write(second, "Look here.", pasted(commentIn(first, "Why?")));
    await open(second);
    await open(third);
    expect(messageIn(third)).toEqual(["Look here.", "Why?"]);
    expect(messageIn(second)).toEqual(empty);
  });
});

describe("a message in an old chat of the step", () => {
  it("moves when only its comment can say so, as after a reload, and with each redo", async () => {
    const { first, second, third, screen, open } = await chats();
    await using _screen = screen;
    write(first, "Please.", commentIn(first, "Why?"));
    await open(second);
    expect(messageIn(second)).toEqual(["Please.", "Why?"]);
    expect(messageIn(first)).toEqual(empty);
    // It was added in the first chat, and says now that it waits in the second.
    expect(store().getComposerDraft(second)?.reviewComments[0]?.sectionId).toBe(
      sectionOf(step, second.threadId),
    );
    await open(third);
    expect(messageIn(third)).toEqual(["Please.", "Why?"]);
    expect(messageIn(second)).toEqual(empty);
  });

  it("moves after two reloads in a row", async () => {
    const before = await chats();
    await using _before = before.screen;
    write(before.first, "Please.", commentIn(before.first, "Why?"));
    await before.open(before.second);
    const { reviewComments } = store().getComposerDraft(before.second)!;
    // The page loads anew: another server knows nothing, and the browser has saved the message.
    const after = await chats();
    await using _after = after.screen;
    write(after.second, "Please.", ...reviewComments);
    await after.open(after.third);
    expect(messageIn(after.third)).toEqual(["Please.", "Why?"]);
    expect(messageIn(after.second)).toEqual(empty);
  });

  it("moves also when a failed send puts it back there later, out of any old chat", async () => {
    const { first, second, third, screen, open } = await chats();
    await using _screen = screen;
    await open(first);
    await open(second);
    await open(third);
    write(first, "Use the old queue.");
    await open(third);
    expect(messageIn(third)).toEqual(["Use the old queue."]);
    expect(messageIn(first)).toEqual(empty);
    write(second, "And this.", commentIn(second, "Why?"));
    await open(third);
    // Words stand in the new message by now, so only the comment goes there.
    expect(messageIn(third)).toEqual(["Use the old queue.", "Why?"]);
    expect(messageIn(second)).toEqual(["And this."]);
  });

  it("is the newest one when several hold words", async () => {
    const { first, second, third, screen, open } = await chats();
    await using _screen = screen;
    await open(first);
    await open(second);
    write(first, "Older words.");
    write(second, "Newer words.");
    await open(third);
    expect(messageIn(third)).toEqual(["Newer words."]);
    expect(messageIn(first)).toEqual(["Older words."]);
  });
});
