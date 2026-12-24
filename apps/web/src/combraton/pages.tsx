// The three pages of ours. Each route file only reads its address and names one of them.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import {
  resolveThreadListStatus,
  type ThreadListStatus,
} from "@combraton-base/client-runtime/state/thread-status";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { StepState } from "@combraton/drawing/views";
import { plainDrawing, type ProjectPage, type WorkPlace } from "@combraton/web";
import { PlainChatScreen } from "@combraton/web/plain-chat";
import { ProjectScreen } from "@combraton/web/project-screen";
import { WorkPage } from "@combraton/web/work-page";
import { type ReactNode, useState } from "react";

import { SidebarInset } from "../components/ui/sidebar";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useThreadShell } from "../state/entities";
import { useAgentOf } from "./agents";
import { CombratonScreens } from "./host";

function Page({
  environmentId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  return (
    <SidebarInset
      {...workspaceAreaProps("work", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <CombratonScreens environmentId={environmentId}>{children}</CombratonScreens>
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
      <WorkPage key={workId} workId={workId} place={place} />
    </Page>
  );
}

/** The memory, the templates or the drawing rules of a project. */
export function ProjectRoutePage({
  environmentId,
  projectId,
  page,
}: {
  readonly environmentId: string;
  readonly projectId: string;
  readonly page: ProjectPage;
}) {
  return (
    <Page environmentId={EnvironmentId.make(environmentId)}>
      <ProjectScreen projectId={projectId} page={page} />
    </Page>
  );
}

const stepStateOf = (status: ThreadListStatus): StepState => {
  switch (status) {
    case "approval":
    case "input":
    case "action":
    case "request":
      return "needsYou";
    case "failed":
    case "limited":
      return "failed";
    case "ready":
      return "done";
    default:
      return "working";
  }
};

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
  const [place, setPlace] = useState<WorkPlace>({ ...plainDrawing, stepId: "chat" });
  return (
    <Page environmentId={environmentId}>
      {thread === null ? null : (
        <PlainChatScreen
          chat={{
            chatId,
            projectId: thread.projectId,
            title: thread.title,
            agent: agent ?? "claude",
            state: stepStateOf(resolveThreadListStatus(thread)),
            startedAt: thread.createdAt,
          }}
          place={place}
          onPlace={(next) => setPlace({ ...plainDrawing, ...next })}
        />
      )}
    </Page>
  );
}
