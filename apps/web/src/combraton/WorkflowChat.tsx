// The chat about a whole workflow for our own pages, which draw it: what was said in it, and who answers.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { resolveActiveThreadRun } from "@combraton-base/client-runtime/state/thread-workflows";
import {
  type EnvironmentId,
  type ScopedThreadRef,
  type ServerProvider,
  ThreadId,
} from "@combraton-base/contracts";
import { worksWithOf } from "@combraton-base/shared/stepModel";
import type { AskChat, Host } from "@combraton/web";
import * as DateTime from "effect/DateTime";
import { AsyncResult } from "effect/reactivity";
import type { ComponentProps } from "react";

import { useThreadHistory, useThreadProjection, useThreadStatus } from "../state/entities";
import { useEnvironmentProviders } from "../state/environments";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { agentIn } from "./agents";
import { askLinesOf, type ChatRecord } from "./askLines";
import { problemOfWatch } from "./callProblem";
import { historyControlsOf } from "./chatHistory";

type Props = ComponentProps<Host["WorkflowChat"]>;

const noProviders: readonly ServerProvider[] = [];

function answererOf(
  providers: readonly ServerProvider[],
  selection: Parameters<typeof worksWithOf>[1],
): AskChat["by"] {
  const agent = agentIn(providers, selection.instanceId);
  const provider = providers.find(({ instanceId }) => instanceId === selection.instanceId);
  if (agent === null || provider === undefined) return null;
  const { model, effort } = worksWithOf(provider, selection);
  return { agent, model: model ?? null, effort: effort ?? null };
}

// While its last work is only being put away, the agent has said all.
function answersSince(record: ChatRecord): string | null {
  const run = resolveActiveThreadRun(record);
  if (run === null || run.status === "waiting") return null;
  return DateTime.formatIso(run.startedAt ?? run.requestedAt);
}

function OneChat({
  threadRef,
  children,
}: Pick<Props, "children"> & { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const status = useThreadStatus(threadRef);
  const projection = useThreadProjection(threadRef)?.projection;
  const history = useThreadHistory(threadRef);
  const providers = useEnvironmentProviders().get(environmentId) ?? noProviders;
  const load = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load earlier lines of the chat of a workflow",
    reportFailure: false,
  });
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  if (status === "deleted") return children(null);
  const stop = async () => {
    const result = await interrupt({ environmentId, input: { threadId } });
    if (AsyncResult.isFailure(result)) throw problemOfWatch(result.cause);
  };
  if (!projection) {
    const nothing = { lines: [], earlier: null, by: null, answersSince: null };
    return children({ isLoaded: false, isUpToDate: false, ...nothing, stop });
  }
  const more = historyControlsOf(history, threadId, (input) => load({ environmentId, input }));
  return children({
    isLoaded: true,
    // After a lost connection it is "live" only when the server has sent all that came meanwhile.
    isUpToDate: status === "live",
    lines: askLinesOf(projection, threadId, (id) => agentIn(providers, id)),
    earlier: more ? { isLoading: more.loading, load: () => void more.onLoadEarlier() } : null,
    by: answererOf(providers, projection.thread.modelSelection),
    answersSince: answersSince(projection),
    stop,
  });
}

/** Hands the chat about a workflow to what draws it, kept up to date. */
export function WorkflowChat({
  environmentId,
  chatId,
  children,
}: Props & { readonly environmentId: EnvironmentId }) {
  if (chatId === null) return children(null);
  const threadRef = scopeThreadRef(environmentId, ThreadId.make(chatId));
  return <OneChat threadRef={threadRef}>{children}</OneChat>;
}
