// The three pages of ours. Each route file only reads its address and names one of them.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import {
  connectionLost,
  noServer,
  plainDrawing,
  ProblemNote,
  type ProjectPage,
  type TemplatePlace,
  type WorkPlace,
} from "@combraton/web";
import { PlainChatScreen } from "@combraton/web/plain-chat";
import { ProjectScreen } from "@combraton/web/project-screen";
import { WorkPage } from "@combraton/web/work-page";
import { useAtomValue } from "@effect/atom-react";
import { type ReactNode, useState } from "react";

import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useThreadShell } from "../state/entities";
import { environmentUnreachableAtom } from "../state/presentation";
import { useAgentOf } from "./agents";
import { chatState } from "./chatState";
import { CombratonScreens } from "./host";
import { TellMeLine } from "./waitingNoticesAsk";

// Instead of a page that would wait for ever.
function NoServer() {
  return (
    <>
      <WorkspacePageHeader electron={isElectron} className="border-b" />
      <div className="p-3">
        <ProblemNote problem={noServer()} />
      </div>
    </>
  );
}

function Page({
  environmentId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  const hasNoServer = useAtomValue(environmentUnreachableAtom(environmentId));
  return (
    <SidebarInset
      {...workspaceAreaProps("work", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      {hasNoServer ? (
        <NoServer />
      ) : (
        <CombratonScreens environmentId={environmentId}>{children}</CombratonScreens>
      )}
    </SidebarInset>
  );
}

/** One piece of work: its drawing, comparison or receipt. */
export function WorkRoutePage({
  environmentId,
  workId,
  place,
}: {
  readonly environmentId: string;
  readonly workId: string;
  readonly place: WorkPlace;
}) {
  return (
    <Page environmentId={EnvironmentId.make(environmentId)}>
      <TellMeLine environmentId={environmentId} workId={workId} />
      <WorkPage key={workId} workId={workId} place={place} />
    </Page>
  );
}

/** The memory, the templates, the drawing rules or the answer before a run of a project. */
export function ProjectRoutePage({
  environmentId,
  projectId,
  page,
  template,
}: {
  readonly environmentId: string;
  readonly projectId: string;
  readonly page: ProjectPage;
  readonly template: TemplatePlace | null;
}) {
  return (
    <Page environmentId={EnvironmentId.make(environmentId)}>
      <ProjectScreen projectId={projectId} page={page} template={template} />
    </Page>
  );
}

/** The drawing of a normal chat: one card, opened on the chat itself. */
export function ChatRoutePage({
  environmentId: server,
  chatId,
}: {
  readonly environmentId: string;
  readonly chatId: string;
}) {
  const environmentId = EnvironmentId.make(server);
  const thread = useThreadShell(scopeThreadRef(environmentId, ThreadId.make(chatId)));
  const agent = useAgentOf(environmentId, thread?.providerInstanceId ?? "");
  const now = thread === null ? null : chatState(thread);
  const [place, setPlace] = useState<WorkPlace>({ ...plainDrawing, stepId: "chat" });
  return (
    <Page environmentId={environmentId}>
      {thread === null || now === null ? null : (
        <PlainChatScreen
          chat={{
            chatId,
            projectId: thread.projectId,
            title: thread.title,
            agent: agent ?? "unknown",
            state: now.state,
            startedAt: thread.createdAt,
          }}
          place={place}
          onPlace={(next) => setPlace({ ...plainDrawing, ...next })}
          problem={now.connectionLost ? connectionLost() : null}
        />
      )}
    </Page>
  );
}
