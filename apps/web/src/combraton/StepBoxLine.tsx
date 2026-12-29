// oxlint-disable combraton/no-untranslated-copy -- words on screen are plain English, as on our screens
// The line in the message box of a step's chat that says whom the words are for. The box of the whole
// workflow has its line in the same place, so that nobody mixes the two up.
import type { EnvironmentId } from "@combraton-base/contracts";
import { type AgentId, agentNames } from "@combraton/drawing";
import type { WorkRow } from "@combraton/drawing/views";
import { chatInWork } from "@combraton/web";

import { useAgentOf } from "./agents";
import { useWorkRows } from "./allWork";
import { AgentPicture } from "./host";

// What the chat is named by: its step now, or its place when it is of an earlier round or run.
function whereIs(rows: readonly WorkRow[], chatId: string): string | null {
  if (chatInWork(rows, chatId).step === null) return null;
  const chat = rows.flatMap(({ chats }) => chats).find((one) => one.chatId === chatId);
  if (chat === undefined) return "an earlier chat of this workflow";
  return chat.stepId === null ? "the chat of the drawing" : `“${chat.name}”`;
}

const Whom = ({ agent }: { readonly agent: AgentId | null }) =>
  agent === null ? (
    <span className="font-semibold text-foreground">the agent</span>
  ) : (
    <>
      <span aria-hidden className="ms-0.5 me-1.5 inline-flex align-text-bottom">
        <AgentPicture agent={agent} />
      </span>
      <span className="font-semibold text-foreground">{agentNames[agent]}</span>
    </>
  );

/** "To Codex in “Read the code”, and nobody else", or nothing in a chat of the person's own. */
export function StepBoxLine({
  environmentId,
  chatId,
  chosen,
}: {
  readonly environmentId: EnvironmentId;
  readonly chatId: string | null;
  /** The set-up agent whom the words reach, or `null` while nobody can say it. */
  readonly chosen: string | null;
}) {
  const where = whereIs(useWorkRows(environmentId), chatId ?? "");
  const agent = useAgentOf(environmentId, chosen ?? "");
  if (where === null) return null;
  return (
    <p
      data-step-box-line
      // A long name takes another line: its end says that nobody else gets the words.
      className="px-3.5 pt-2.5 text-sm wrap-anywhere text-muted-foreground"
    >
      To <Whom agent={agent} /> in {where}, and nobody else
    </p>
  );
}
