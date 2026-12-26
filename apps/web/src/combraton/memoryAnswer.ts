// What the memory of the project answered an agent, out of what the agent's app hands on.
import { turnItemOutputText } from "@combraton-base/client-runtime/work-log/item-detail";
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { resolveCombratonMcpToolId } from "@combraton-base/shared/combratonMcpToolPresentation";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const readAnswer = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ known: Schema.String })),
);

/** The notes, word for word as the agent got them. `null` for any other tool or answer. */
export function answerOfMemory(item: OrchestrationV2TurnItem): string | null {
  if (item.type !== "dynamic_tool" || resolveCombratonMcpToolId(item.toolName) !== "memory_ask")
    return null;
  return Option.match(readAnswer(turnItemOutputText(item)), {
    onNone: () => null,
    onSome: ({ known }) => known,
  });
}
