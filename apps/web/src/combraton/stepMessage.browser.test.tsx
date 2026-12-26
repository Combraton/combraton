// What waits for the agent of a step goes along when the step gets a new chat, in the panel itself.
import "../index.css";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { RunView, StepView } from "@combraton/drawing/views";
import { RegistryContext } from "@effect/atom-react";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { useComposerDraftStore } from "../composerDraftStore";
import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import LineComments from "./LineComments";
import { files } from "./lineCommentsExample";
import { liveExample } from "./liveExample";
import { registryWith } from "./sidebarExample";
import { StepChat } from "./StepChat";

const here = EnvironmentId.make("redo");
const oldChat = scopeThreadRef(here, ThreadId.make("agent-failed-chat-build"));
const newChat = scopeThreadRef(here, ThreadId.make("the-new-chat"));
const store = () => useComposerDraftStore.getState();
const messageIn = (chat: typeof oldChat) => store().getComposerDraft(chat);
const commentsIn = (chat: typeof oldChat) =>
  (messageIn(chat)?.reviewComments ?? []).map(({ text }) => text);

const buildAs =
  (now: Partial<StepView>) =>
  (run: RunView): RunView => ({
    ...run,
    steps: run.steps.map((step) => (step.stepId === "build" ? { ...step, ...now } : step)),
  });
const redone = { round: 2, state: "working", chatId: newChat.threadId } as const;

function panel() {
  useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
  const registry = registryWith((seed) =>
    [oldChat, newChat].map((chat) =>
      seed(
        environmentThreadShells.threadShellAtom(chat),
        makeThreadFixture({ environmentId: here, id: chat.threadId }),
      ),
    ),
  );
  return liveExample(
    "agent-failed",
    (base) => ({
      stepDetails: async (input) => ({ ...(await base.stepDetails(input)), changedFiles: files }),
    }),
    {
      host: {
        LineComments: (props) => <LineComments environmentId={here} {...props} />,
        StepChat: (props) => <StepChat environmentId={here} {...props} />,
      },
      around: (page) => <RegistryContext value={registry}>{page}</RegistryContext>,
    },
  );
}

type Screen = Awaited<ReturnType<ReturnType<typeof panel>["show"]>>;
const messageBox = (screen: Screen) => screen.getByRole("textbox", { name: "Message Thread" });

async function withComment({ show }: ReturnType<typeof panel>) {
  const screen = await show({ stepId: "build" });
  await screen.getByRole("button", { name: /^Changes/ }).click();
  await screen.getByText("new line").click();
  await userEvent.fill(screen.getByRole("textbox", { name: /^Comment on/ }), "Say why.");
  await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
  await screen.getByRole("button", { name: "Go to the message" }).click();
  await expect.element(messageBox(screen)).toBeVisible();
  expect(commentsIn(oldChat)).toEqual(["Say why."]);
  return screen;
}

it("brings an added comment into the new chat, also when only the chat is open", async () => {
  const live = panel();
  await using screen = await withComment(live);
  await expect.element(messageBox(screen)).toHaveTextContent("queue.ts L2");
  live.change(buildAs(redone));
  await expect.poll(() => commentsIn(newChat)).toEqual(["Say why."]);
  expect(commentsIn(oldChat)).toEqual([]);
  await expect.element(messageBox(screen)).toHaveTextContent("queue.ts L2");
});

it("brings words along that stand alone in the message box", async () => {
  const live = panel();
  await using screen = await live.show({ stepId: "build" });
  await expect.element(messageBox(screen)).toBeVisible();
  await messageBox(screen).click();
  await userEvent.keyboard("Use the old queue.");
  live.change(buildAs(redone));
  await expect.poll(() => messageIn(newChat)?.prompt).toBe("Use the old queue.");
  expect(messageIn(oldChat)?.prompt ?? "").toBe("");
  await expect.element(messageBox(screen)).toHaveTextContent("Use the old queue.");
});

it("moves nothing for a step that was taken over from the first path", async () => {
  const live = panel();
  await using screen = await withComment(live);
  live.change(buildAs({ ...redone, state: "done", reused: true }));
  await screen.getByRole("button", { name: /^Changes/ }).click();
  await expect.element(screen.getByText(/\+new line/)).toBeVisible();
  expect(commentsIn(oldChat)).toEqual(["Say why."]);
  expect(messageIn(newChat)).toBeNull();
});
