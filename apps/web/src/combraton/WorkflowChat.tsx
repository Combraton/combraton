// The chat about a whole workflow for our own pages, which draw it: what was said in it, and who answers.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import {
  type EnvironmentId,
  type ScopedThreadRef,
  type ServerProvider,
  ThreadId,
} from "@combraton-base/contracts";
import type { Host } from "@combraton/web";
import { AsyncResult } from "effect/reactivity";
import type { ComponentProps } from "react";

import {
  useThreadError,
  useThreadHistory,
  useThreadProjection,
  useThreadStatus,
} from "../state/entities";
import { useEnvironmentProviders } from "../state/environments";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { askChatOf } from "./askChatOf";
import { problemOfWatch } from "./callProblem";
import { historyControlsOf } from "./chatHistory";
import { useChatOnScreen } from "./chatsOnScreen";

type Props = ComponentProps<Host["WorkflowChat"]>;

const noProviders: readonly ServerProvider[] = [];

function OneChat({
  threadRef,
  children,
}: Pick<Props, "children"> & { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  useChatOnScreen(threadRef);
  const status = useThreadStatus(threadRef);
  const hasFailed = useThreadError(threadRef) !== null;
  const record = useThreadProjection(threadRef)?.projection ?? null;
  const history = useThreadHistory(threadRef);
  const providers = useEnvironmentProviders().get(environmentId) ?? noProviders;
  const load = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    label: "load earlier lines of the chat of a workflow",
    reportFailure: false,
  });
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const stop = async () => {
    const result = await interrupt({ environmentId, input: { threadId } });
    if (AsyncResult.isFailure(result)) throw problemOfWatch(result.cause);
  };
  const more = historyControlsOf(history, threadId, (input) => load({ environmentId, input }));
  const earlier = more ? { isLoading: more.loading, load: () => void more.onLoadEarlier() } : null;
  const known = { chatId: threadId, status, hasFailed, record, providers, earlier, stop };
  return children(askChatOf(known));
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
