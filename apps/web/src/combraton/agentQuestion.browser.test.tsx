// The question of an agent in the chat of its step, and beside that chat in our panel.
import "../index.css";

import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, RuntimeRequestId, ThreadId } from "@combraton-base/contracts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { ComposerPendingUserInputPanel } from "../components/chat/ComposerPendingUserInputPanel";
import type { PendingUserInput } from "../session-logic";
import { QuestionPlace, useAskingStep } from "./AgentQuestion";
import { callsFor } from "./calls";
import { ChatFilterContext } from "./FoundLines";
import { aMoment } from "./liveExample";

const environmentId = EnvironmentId.make("asking");
Object.assign(callsFor(environmentId), callsOf("agent-offers"));

const question: PendingUserInput["questions"][number] = {
  id: "how-long",
  header: "Retries",
  question: "How long should a failed message keep retrying?",
  multiSelect: false,
  options: [
    { label: "6 hours (Recommended)", value: "six", description: "As long as parcels wait." },
    { label: "24 hours", description: "24 hours" },
  ],
};
const prompt = (questions = [question]): PendingUserInput => ({
  requestId: RuntimeRequestId.make("request-4"),
  createdAt: "2026-12-24T10:00:00.000Z",
  dismissible: false,
  responseCapability: "live",
  questions,
});

// The place above the message box, as the app builds it.
function Box({
  chatId,
  asked,
  onChoose,
}: {
  readonly chatId: string;
  readonly asked: PendingUserInput;
  readonly onChoose: (questionId: string, value: string) => boolean;
}) {
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  const step = useAskingStep(threadRef, asked);
  return (
    <form data-chat-composer-form className="flex w-180 flex-col p-10">
      {step?.isAbove ? null : (
        <QuestionPlace step={step}>
          <ComposerPendingUserInputPanel
            pendingUserInputs={[asked]}
            cwd={undefined}
            threadRef={threadRef}
            respondingRequestIds={[]}
            answers={{}}
            questionIndex={0}
            onToggleOption={onChoose}
            onAdvance={() => undefined}
            onDismiss={() => undefined}
          />
        </QuestionPlace>
      )}
      <div contentEditable data-testid="composer-editor" role="textbox" aria-label="Message" />
    </form>
  );
}

const ofStep = "agent-offers-chat-plan";
const card = () => page.getByRole("region", { name: question.question });

it("has the same card in the chat as in every other place, and sends what the agent wants", async () => {
  const onChoose = vi.fn(() => true);
  await using _screen = await render(<Box chatId={ofStep} asked={prompt()} onChoose={onChoose} />);
  await expect.element(card().getByText("Plan the retry rules")).toBeVisible();
  await expect.element(card().getByText("As long as parcels wait.")).toBeVisible();
  await card().getByRole("button", { name: "6 hours suggested" }).click();
  await expect.poll(() => onChoose.mock.calls).toEqual([["how-long", "six"]]);
});

it("leads to the message box for other words, where a digit is a letter", async () => {
  const onChoose = vi.fn(() => true);
  await using _screen = await render(<Box chatId={ofStep} asked={prompt()} onChoose={onChoose} />);
  await card().getByRole("button", { name: "Say something else" }).click();
  await userEvent.keyboard("2 days");
  await expect.element(page.getByRole("textbox")).toHaveTextContent("2 days");
  expect(onChoose).not.toHaveBeenCalled();
});

it("answers to its number, but not while it is put off", async () => {
  const onChoose = vi.fn(() => true);
  await using _screen = await render(<Box chatId={ofStep} asked={prompt()} onChoose={onChoose} />);
  await card().getByRole("button", { name: "Later" }).click();
  await expect.element(card().getByText(/^Waiting for your answer: /)).toBeVisible();
  await userEvent.keyboard("2");
  await aMoment();
  expect(onChoose).not.toHaveBeenCalled();
  await card().getByRole("button", { name: "Answer now" }).click();
  await userEvent.keyboard("2");
  await expect.poll(() => onChoose.mock.calls).toEqual([["how-long", "24 hours"]]);
});

it("leaves to the app what no single button can answer, and the chats of no step", async () => {
  const other = { ...question, id: "other", question: "And how often?" };
  const several = { ...question, multiSelect: true };
  const alike = {
    ...question,
    options: [...question.options, { label: "6 hours", description: "Not the same one." }],
  };
  for (const [chatId, asked] of [
    [ofStep, prompt([question, other])],
    [ofStep, prompt([several])],
    // Our card would show the same words twice.
    [ofStep, prompt([alike])],
    ["a-normal-chat", prompt()],
  ] as const) {
    await using _screen = await render(<Box chatId={chatId} asked={asked} onChoose={() => true} />);
    await expect.element(page.getByText("Retries")).toBeVisible();
    await expect.element(card()).not.toBeInTheDocument();
  }
});

it("does not ask a second time in the panel, which has the buttons above the chat", async () => {
  const filter = { show: "everything", query: "", asked: 0, askedAbove: ["request-4"] } as const;
  const onChoose = vi.fn(() => true);
  await using _screen = await render(
    <ChatFilterContext value={filter}>
      <Box chatId={ofStep} asked={prompt()} onChoose={onChoose} />
    </ChatFilterContext>,
  );
  await expect.element(page.getByRole("textbox")).toBeInTheDocument();
  await expect.element(card()).not.toBeInTheDocument();
  await userEvent.keyboard("1");
  await aMoment();
  expect(onChoose).not.toHaveBeenCalled();
});

it("asks in the chat of the panel when the panel has no buttons for it", async () => {
  const filter = { show: "everything", query: "", asked: 0, askedAbove: [] } as const;
  const onChoose = vi.fn(() => true);
  await using _screen = await render(
    <ChatFilterContext value={filter}>
      <Box chatId={ofStep} asked={prompt()} onChoose={onChoose} />
    </ChatFilterContext>,
  );
  await card().getByRole("button", { name: "24 hours" }).click();
  await expect.poll(() => onChoose.mock.calls).toEqual([["how-long", "24 hours"]]);
});
