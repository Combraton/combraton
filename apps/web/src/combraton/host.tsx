// What our screens need from the app around them, filled from the app.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { AgentId } from "@combraton/drawing";
import {
  CallsContext,
  ConnectedContext,
  type Host,
  HostContext,
  type LineCommentsProps,
  type LogProps,
  NameTipContext,
  plainDrawing,
} from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { type ComponentProps, createContext, lazy, type ReactNode, Suspense, use } from "react";

import { ESCAPE_LAYER_SELECTOR } from "../components/chat/composerFocusRedirect";
import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { MiniMaxMark } from "../components/settings/MiniMaxMark";
import { writeTextToClipboard } from "../hooks/useCopyToClipboard";
import { useServerConfigs } from "../state/entities";
import { environmentPresentations } from "../state/presentation";
import { buildThreadRouteParams } from "../threadRoutes";
import { driverOfAgent, useAgents, useUsual, useVersions } from "./agents";
import { ProjectChatsOf, useIsProjectGone, useProjectFolder } from "./allProjects";
import { callsFor } from "./calls";
import { useEditors } from "./editors";
import { LeaveGuard } from "./LeaveGuard";
import { nameTip } from "./NameTip";
import { PageHeader } from "./PageHeader";
import { ChatProblems, ChatTurnOf, StepChat } from "./StepChat";
import { useChangeGoal } from "./changeGoal";
import { useProjectName } from "./projectName";
import { useProjectWays } from "./projectWays";
import { useRunsIn } from "./runsIn";
import { useKeys } from "./useKeys";
import { searchOf } from "./workAddress";
import { WorkflowChat } from "./WorkflowChat";

// The diff brings a lot of code, and most of our screens show none.
const PatchView = lazy(() => import("./Patch"));

const AgentTextView = lazy(() => import("./AgentText"));

// The words themselves stand there until they are drawn, so that nothing is empty meanwhile.
function AgentText(props: ComponentProps<Host["AgentText"]>) {
  const words = <p className="text-sm whitespace-pre-wrap wrap-anywhere">{props.text}</p>;
  return (
    <Suspense fallback={words}>
      <AgentTextView {...props} />
    </Suspense>
  );
}

const ServerContext = createContext<EnvironmentId | null>(null);

function ServerStepChat(props: Omit<Parameters<typeof StepChat>[0], "environmentId">) {
  const environmentId = use(ServerContext);
  return environmentId === null ? null : <StepChat environmentId={environmentId} {...props} />;
}

function ServerChatProblems(props: Omit<Parameters<typeof ChatProblems>[0], "environmentId">) {
  const environmentId = use(ServerContext);
  return environmentId === null ? (
    props.children([], true)
  ) : (
    <ChatProblems environmentId={environmentId} {...props} />
  );
}

function ServerWorkflowChat(props: ComponentProps<Host["WorkflowChat"]>) {
  const environmentId = use(ServerContext);
  return environmentId === null ? (
    props.children(null)
  ) : (
    <WorkflowChat environmentId={environmentId} {...props} />
  );
}

function ServerChatTurnOf(props: ComponentProps<Host["ChatTurnOf"]>) {
  const environmentId = use(ServerContext);
  return environmentId === null ? (
    props.children(null)
  ) : (
    <ChatTurnOf environmentId={environmentId} {...props} />
  );
}

function ServerProjectChats(props: ComponentProps<Host["ProjectChats"]>) {
  const environmentId = use(ServerContext);
  return environmentId === null ? null : (
    <ProjectChatsOf environmentId={environmentId} {...props} />
  );
}

// The log draws the lines of a chat with the app's own timeline, which brings a lot of code.
const RunLines = lazy(() => import("./runLog/RunLines"));

function ServerRunLines(props: LogProps) {
  const environmentId = use(ServerContext);
  return environmentId === null ? null : (
    <Suspense fallback={<div className="min-h-0 flex-1" />}>
      <RunLines environmentId={environmentId} {...props} />
    </Suspense>
  );
}

const serverChats: Pick<
  Host,
  "StepChat" | "ChatTurnOf" | "ChatProblems" | "RunLines" | "WorkflowChat"
> = {
  StepChat: ServerStepChat,
  ChatTurnOf: ServerChatTurnOf,
  ChatProblems: ServerChatProblems,
  RunLines: ServerRunLines,
  WorkflowChat: ServerWorkflowChat,
};

const LineCommentsView = lazy(() => import("./LineComments"));

function ServerLineComments(props: LineCommentsProps) {
  const environmentId = use(ServerContext);
  return environmentId === null ? (
    props.children
  ) : (
    <Suspense fallback={null}>
      <LineCommentsView environmentId={environmentId} {...props} />
    </Suspense>
  );
}

function Patch({ patch }: { readonly patch: string }) {
  return (
    <Suspense fallback={null}>
      <PatchView patch={patch} />
    </Suspense>
  );
}

/** The small picture of an agent. It has no name, so that has to stand beside it. */
export function AgentPicture({ agent }: { readonly agent: AgentId }) {
  if (agent === "minimax") return <MiniMaxMark aria-hidden className="size-4" />;
  const driverKind = driverOfAgent[agent];
  if (driverKind === undefined) return null;
  return <ProviderInstanceIcon driverKind={driverKind} displayName="" iconClassName="size-4" />;
}

/** Goes to a place of a piece of work. What is left out is as in the plain drawing. */
export function useOpenWork(environmentId: EnvironmentId): Host["openWork"] {
  const navigate = useNavigate();
  return (workId, place) => {
    void navigate({
      to: "/work/$environmentId/$workId",
      params: { environmentId, workId },
      search: searchOf({ ...plainDrawing, ...place }),
    });
  };
}

function useAppHost(environmentId: EnvironmentId): Host {
  const navigate = useNavigate();
  const agents = useAgents(environmentId);
  const openWork = useOpenWork(environmentId);
  const projectWays = useProjectWays(environmentId);
  const versions = useVersions(environmentId);
  const changeGoal = useChangeGoal(environmentId);
  const usual = useUsual(environmentId);
  const projectName = useProjectName(environmentId);
  const projectFolder = useProjectFolder(environmentId);
  const isProjectGone = useIsProjectGone(environmentId);
  const keys = useKeys(environmentId);
  const editors = useEditors(environmentId);
  const runsIn = useRunsIn(environmentId);
  const homeFolder = useServerConfigs().get(environmentId)?.homeDirectory ?? null;
  return {
    ...keys,
    ...agents,
    ...usual,
    projectName,
    projectFolder,
    isProjectGone,
    ProjectChats: ServerProjectChats,
    openChat: (chatId) =>
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, ThreadId.make(chatId))),
      }),
    openWork,
    homeFolder,
    ...editors,
    runsIn,
    ...projectWays,
    LeaveGuard,
    changeGoal,
    openAgentSettings: () => void navigate({ to: "/settings/providers" }),
    isCovered: () => document.querySelector(ESCAPE_LAYER_SELECTOR) !== null,
    copyText: async (text) => {
      await writeTextToClipboard(text);
    },
    PageHeader,
    AgentPicture,
    ...serverChats,
    versions,
    AgentText,
    Patch,
    LineComments: ServerLineComments,
  };
}

/** Gives our screens the app and the calls to one server. Everything of ours stands inside it. */
export function CombratonScreens({
  environmentId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  const phase = useAtomValue(environmentPresentations.connectionPhaseAtom(environmentId));
  return (
    <ServerContext value={environmentId}>
      <HostContext value={useAppHost(environmentId)}>
        <CallsContext value={callsFor(environmentId)}>
          <ConnectedContext value={phase === "connected"}>
            <NameTipContext value={nameTip}>{children}</NameTipContext>
          </ConnectedContext>
        </CallsContext>
      </HostContext>
    </ServerContext>
  );
}
