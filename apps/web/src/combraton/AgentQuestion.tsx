// Where the question of a step's agent stands: as our card in its chat, or above that chat in our panel.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import type { ThreadPendingUserInput } from "@combraton-base/client-runtime/state/thread-requests";
import { areApart } from "@combraton/drawing";
import { ChatQuestion } from "@combraton/web";
import { type ReactNode, use } from "react";

import { ComposerBanner } from "../components/chat/ComposerBanner";
import { useWorkRows } from "./allWork";
import { ChatFilterContext } from "./FoundLines";

type Asked = ThreadPendingUserInput["questions"][number];

/** The step that asks, for a question that our buttons can answer. */
export interface AskingStep {
  readonly name: string;
  readonly othersWork: boolean;
  /** Our panel shows the question above this chat already, with its buttons. */
  readonly isAbove: boolean;
}

// The server offers the answers outside of the chat in the same case: see `isPlainChoice` there.
const isPlainChoice = ({ options, multiSelect, initialAnswer }: Asked) =>
  options.length > 0 &&
  areApart(options.map(({ label }) => label)) &&
  !multiSelect &&
  initialAnswer === undefined &&
  options.every(({ preview }) => preview === undefined);

/** `null` for a chat that belongs to no step, and for questions that only the app's own card can ask. */
export function useAskingStep(
  { environmentId, threadId }: ScopedThreadRef,
  prompt: ThreadPendingUserInput | null,
): AskingStep | null {
  const rows = useWorkRows(environmentId);
  const askedAbove = use(ChatFilterContext)?.askedAbove ?? [];
  const [question, second] = prompt?.questions ?? [];
  if (!prompt || !question || second || !isPlainChoice(question)) return null;
  for (const { chats } of rows) {
    const step = chats.find(({ chatId, stepId }) => chatId === threadId && stepId !== null);
    if (step === undefined) continue;
    // After its end the chat is one like any other, and nothing in the run waits for the answer.
    if (step.state !== "working" && step.state !== "needsYou") return null;
    return {
      name: step.name,
      othersWork: chats.some((one) => one !== step && one.state === "working"),
      isAbove: askedAbove.includes(prompt.requestId),
    };
  }
  return null;
}

/** What holds the question above the message box: nothing around our card, or the app's own drawer. */
export function QuestionPlace({
  step,
  children,
}: {
  readonly step: AskingStep | null;
  readonly children: ReactNode;
}) {
  if (step === null) {
    return (
      <ComposerBanner.Attachment>
        <ComposerBanner.Root data-chat-composer-top-drawer="true" variant="info">
          {children}
        </ComposerBanner.Root>
      </ComposerBanner.Attachment>
    );
  }
  return (
    // The dock pulls what it holds under the message box, and is seen only with such a surface.
    <div
      data-composer-banner-surface="attached"
      className="-mx-(--chat-composer-drawer-inset) pb-7.25"
    >
      {children}
    </div>
  );
}

// The words that are typed in the message box are the answer while something is asked.
const goToMessageBox = (button: Element) =>
  button
    .closest("[data-chat-composer-form]")
    ?.querySelector<HTMLElement>('[data-testid="composer-editor"]')
    ?.focus();

/** Our card for the question of a step's agent. `onChoose` gets what the agent wants to have back. */
export function AgentQuestion({
  step,
  question,
  numbers,
  keys,
  off,
  isPutOff,
  onPutOff,
  onChoose,
}: {
  readonly step: AskingStep;
  readonly question: Asked;
  /** How many answers a number picks now. The app then leaves these numbers out of the message box. */
  readonly numbers: number;
  readonly keys: string;
  readonly off: boolean;
  readonly isPutOff: boolean;
  readonly onPutOff: (isPutOff: boolean) => void;
  readonly onChoose: (value: string) => void;
}) {
  const answers = question.options.map(({ label, description }) =>
    description === undefined || description === label
      ? { say: label }
      : { say: label, about: description },
  );
  return (
    <div className="contents" data-pending-user-input-options={numbers > 0 ? numbers : undefined}>
      <ChatQuestion
        stepName={step.name}
        question={question.question}
        answers={answers}
        othersWork={step.othersWork}
        {...{ keys, off, isPutOff, onPutOff }}
        onChoose={(index) => {
          const option = question.options[index];
          if (option) onChoose(option.value ?? option.label);
        }}
        onSay={question.allowCustomAnswer === false ? undefined : goToMessageBox}
      />
    </div>
  );
}
