// A pasted secret keeps the words of a new chat on their computer. The person hears it before they
// choose a folder on another one, and once more when the words did stay behind.
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import { pastedSecretReference } from "@combraton-base/client-runtime/secret-request";
import { EnvironmentId, ProjectId } from "@combraton-base/contracts";
import { RouterContextProvider } from "@tanstack/react-router";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

// The pages load late, and their first transform takes longer than a test may.
import "../components/ChatView";
import "@combraton/web/choose-folder";
import type { FakeDriver } from "../../test/fakeEnvironment";
import { ENVIRONMENT_ID, threadWithHistory } from "../../test/fakeEnvironment";
import { render } from "../../test/render";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { changeBox } from "./startBoxes";
import { addressOf, wholeApp } from "./wholeAppExample";
import { WorkflowStartFolder } from "./WorkflowStartFolder";

// oxlint-disable-next-line combraton/no-mock-soup-in-tests -- the socket is the only thing replaced, as in the tests of ChatView; places and keys go through the real app
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const secret = pastedSecretReference("API_KEY", `/state/secrets/files/${"a".repeat(32)}`);
const garden = { id: ProjectId.make("project-garden"), title: "garden" };
const far = EnvironmentId.make("another-computer");

/** The list of folders for a chat with these words, whose own computer is `computer`. */
async function folders(computer: EnvironmentId, words: string) {
  const before = useComposerDraftStore.getState();
  const draftId = DraftId.make(`draft-words-${computer}-${words.length}`);
  before.setProjectDraftThreadId(scopeProjectRef(computer, ProjectId.make("scratch")), draftId);
  before.setPrompt(draftId, words);
  const app = await wholeApp(addressOf.chat("plain"), {
    threads: [threadWithHistory("plain", 3)],
    extraProjects: [garden],
  });
  const list = await render(
    <RouterContextProvider router={app.router}>
      <WorkflowStartFolder draftId={draftId} />
    </RouterContextProvider>,
  );
  await expect.element(page.getByRole("button", { name: /^garden/ })).toBeVisible();
  const { threadId } = useComposerDraftStore.getState().getDraftSession(draftId)!;
  const box = scopedThreadKey(scopeThreadRef(computer, threadId));
  changeBox(box, { kind: "workflow" });
  return {
    draftId,
    address: () => app.router.state.location.pathname,
    // What the app reads again after a restart, and at Send.
    isWorkflow: () => localStorage.getItem(`combraton.start ${box}`) !== null,
    projectOf: () => useComposerDraftStore.getState().getDraftSession(draftId)?.projectId,
    words: () => useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt,
    [Symbol.asyncDispose]: async () => {
      await list.unmount();
      await app[Symbol.asyncDispose]();
      useComposerDraftStore.setState(before, true);
    },
  };
}

const says = (sentence: string) => page.getByText(sentence, { exact: true });
const along = "A workflow needs a project. What you wrote comes along.";
const stays =
  "A workflow needs a project. What you wrote has a pasted secret in it, so it does not go to another computer.";
const stayed = "What you wrote is still in your other new chat";

it("says before the choice that words with a secret do not go to another computer, and leads back to them", async () => {
  await using chat = await folders(far, `Use ${secret}`);
  await expect.element(says(stays)).toBeVisible();
  await expect.element(says(along)).not.toBeInTheDocument();
  await page.getByRole("button", { name: /^garden/ }).click();
  await expect.element(says(stayed)).toBeVisible();
  expect(chat.projectOf()).toBe("scratch");
  expect(chat.words()).toBe(`Use ${secret}`);
  // Both are to start a workflow: Send in the old one gives nothing to one agent.
  const chosen = page.getByRole("button", { name: "Workflow", exact: true, pressed: true });
  await expect.element(chosen).toBeVisible();
  expect(chat.isWorkflow()).toBe(true);
  expect(chat.address()).not.toContain(chat.draftId);
  await page.getByRole("button", { name: "Open it", exact: true }).click();
  await expect.poll(chat.address).toBe(`/draft/${chat.draftId}`);
  await expect.element(says(stayed)).not.toBeInTheDocument();
});

it.each([
  { what: "words without a secret", computer: far, words: "A status page" },
  { what: "a secret on the same computer", computer: ENVIRONMENT_ID, words: `Use ${secret}` },
])("says that they come along, and takes them: $what", async ({ computer, words }) => {
  await using chat = await folders(computer, words);
  await expect.element(says(along)).toBeVisible();
  await page.getByRole("button", { name: /^garden/ }).click();
  await expect.poll(chat.projectOf).toBe(garden.id);
  expect(chat.words()).toBe(words);
  await expect.element(says(stayed)).not.toBeInTheDocument();
});
