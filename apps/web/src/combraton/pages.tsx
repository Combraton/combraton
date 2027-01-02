// The pages of ours. Each route file only reads its address and names one of them.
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
import { Navigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { environmentUnreachableAtom } from "../state/presentation";
import { useAllHaveAnswered, useComputerBeside } from "./allProjects";
import { AllProjectsPage } from "./AllProjectsPage";
import { AllSchedulesPage } from "./AllSchedulesPage";
import { CombratonScreens } from "./host";
import { useNewsOfChat, usePlainChat } from "./plainChat";
import { TellMeLine } from "./waitingNoticesAsk";
import { searchOf } from "./workAddress";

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

// `clip` and not `hidden`: a hidden box still moves when the browser brings something in it into sight, and
// nobody could scroll the top line back.
const Room = ({ children }: { readonly children: ReactNode }) => (
  <SidebarInset
    {...workspaceAreaProps("work", 1)}
    className="h-dvh min-h-0 overflow-clip overscroll-y-none"
  >
    {children}
  </SidebarInset>
);

function Page({
  environmentId,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  const hasNoServer = useAtomValue(environmentUnreachableAtom(environmentId));
  return (
    <Room>
      {hasNoServer ? (
        <NoServer />
      ) : (
        <CombratonScreens environmentId={environmentId}>{children}</CombratonScreens>
      )}
    </Room>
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
  const news = useNewsOfChat(EnvironmentId.make(environmentId), workId);
  return (
    <Page environmentId={EnvironmentId.make(environmentId)}>
      <WorkPage
        key={workId}
        {...{ workId, place, news }}
        note={<TellMeLine environmentId={environmentId} workId={workId} />}
      />
    </Page>
  );
}

// A page of every computer, also while one cannot be reached. What waits beside it is of the person's
// own computer.
function EveryComputer({ children }: { readonly children: ReactNode }) {
  const environmentId = useComputerBeside();
  const allHaveAnswered = useAllHaveAnswered();
  if (environmentId === null) {
    return (
      <Room>{allHaveAnswered ? <NoServer /> : <WorkspacePageHeader electron={isElectron} />}</Room>
    );
  }
  return (
    <Room>
      <CombratonScreens environmentId={environmentId}>{children}</CombratonScreens>
    </Room>
  );
}

/** All projects on every computer. */
export const ProjectsRoutePage = () => (
  <EveryComputer>
    <AllProjectsPage />
  </EveryComputer>
);

/** All schedules on every computer. */
export const SchedulesRoutePage = () => (
  <EveryComputer>
    <AllSchedulesPage />
  </EveryComputer>
);

/** All the work of a project, its memory, or its templates, also at the rules for drawing or at the answer before a run. */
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

/** The drawing of a normal chat: one card. The address of a step's chat leads to that step. */
export function ChatRoutePage({
  environmentId: server,
  chatId,
}: {
  readonly environmentId: string;
  readonly chatId: string;
}) {
  const environmentId = EnvironmentId.make(server);
  const now = usePlainChat(scopeThreadRef(environmentId, ThreadId.make(chatId)));
  const [place, setPlace] = useState<WorkPlace>(plainDrawing);
  if (now !== null && now.step !== null) {
    const { workId, stepId } = now.step;
    return (
      <Navigate
        replace
        to="/work/$environmentId/$workId"
        params={{ environmentId, workId }}
        search={searchOf({ ...plainDrawing, stepId })}
      />
    );
  }
  return (
    <Page environmentId={environmentId}>
      {now === null ? null : (
        <PlainChatScreen
          chat={now.chat}
          place={place}
          onPlace={(next) => setPlace({ ...plainDrawing, ...next })}
          problem={now.connectionLost ? connectionLost() : null}
        />
      )}
    </Page>
  );
}
