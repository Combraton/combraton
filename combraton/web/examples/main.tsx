import "@fontsource-variable/inter";
import "./page.css";
import { StrictMode, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";

import {
  CallsContext,
  HostContext,
  type OldDraft,
  useCalls,
  useHost,
  useStart,
} from "../src/index.ts";
import { ProjectScreen } from "../src/project/project-screen.tsx";
import { ProjectsPage } from "../src/project/projects-page.tsx";
import { SchedulesPage } from "../src/schedule/schedules-page.tsx";
import { WorkItem } from "../src/sidebar/work-item.tsx";
import { StartHead } from "../src/start/start-head.tsx";
import { StartPanel } from "../src/start/start-panel.tsx";
import { useAllWork } from "../src/use-all-work.ts";
import { WorkPage } from "../src/work/work-page.tsx";
import { exampleSchedules } from "./all-schedules.ts";
import { claudeSignedOut, fakeHost } from "./fake-host.tsx";
import { callsOf } from "./fake-server.ts";
import { PartsPage } from "./parts-page.tsx";
import { addressOf, exampleOf, readAddress, type Shown } from "./place.ts";
import { pickupGoal, pickupWorkflow } from "./pickup.ts";
import { exampleAway, exampleProjects } from "./projects.ts";
import { projectId } from "./story.ts";
import { pages } from "./works.ts";

const addressChanged = new Event("popstate");

function go(address: string) {
  history.pushState(null, "", address);
  dispatchEvent(addressChanged);
}

function onAddress(listener: () => void) {
  addEventListener("popstate", listener);
  return () => removeEventListener("popstate", listener);
}

// "away" in the address stands for a page on another computer.
const isAway = new URLSearchParams(location.search).has("away");
const host = { ...fakeHost(go), ...(isAway ? { editors: null } : {}) };

function Sidebar({ shown }: { readonly shown: Shown }) {
  const { openWork, openChat } = useHost();
  const { state: rows } = useAllWork();
  const [unfolded, setUnfolded] = useState<Readonly<Record<string, boolean>>>({});
  return (
    // On a phone the app puts its sidebar away too.
    <nav
      aria-label="Examples"
      className="w-72 shrink-0 overflow-auto border-r bg-sidebar p-2 max-sm:hidden"
    >
      <ul>
        {rows.map((row) => (
          <WorkItem
            onArchive={() => undefined}
            unfolded={unfolded[row.workId] ?? null}
            onUnfold={(next) => setUnfolded({ ...unfolded, [row.workId]: next })}
            key={row.workId}
            row={row}
            time="12 min"
            places={[row.workId]}
            open={shown.kind === "work" && shown.workId === row.workId}
            openChatId={shown.kind === "chat" ? shown.chatId : null}
            onOpenWork={() => openWork(row.workId)}
            onOpenChat={openChat}
          />
        ))}
      </ul>
      <ul className="flex flex-wrap gap-3 border-t p-2 text-sm">
        {[...Object.keys(pages), "parts"].map((name) => (
          <li key={name}>
            <a className="underline" href={addressOf(name)}>
              {name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// The old draft of "Change the goal", which the new drawing replaces.
const old: OldDraft = {
  workId: "edit",
  projectId,
  title: pickupWorkflow.name,
  goal: pickupGoal,
  seen: 1,
  from: { kind: "agent", agent: "codex", model: "gpt-6-sol" },
};

// Stands in for the app's message box.
function MessageBox({
  goal,
  onChange,
  onSend,
}: {
  readonly goal: string;
  readonly onChange: (goal: string) => void;
  readonly onSend: () => void;
}) {
  return (
    <form
      className="flex gap-2 rounded-b-2xl border bg-card p-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <input
        aria-label="Goal"
        value={goal}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm"
      />
      <button type="submit" className="rounded-lg border px-3 text-sm">
        Send
      </button>
    </form>
  );
}

function StartExample({ replaces }: { readonly replaces: OldDraft | null }) {
  const { createWork } = useCalls();
  const { agents } = useHost();
  const start = useStart({
    boxKey: "start",
    createWork,
    agents,
    projectId,
    chatId: null,
    replaces,
  });
  const [goal, setGoal] = useState(replaces?.goal ?? "");
  const send = async () => {
    const workId = await start.draw({ goal: goal.trim(), onlyText: true });
    if (workId !== null) host.openWork(workId);
  };
  return (
    <main className="mx-auto mt-auto w-full max-w-184 p-3 sm:p-6">
      <div className="pb-12">
        <StartHead isWorkflow>
          {/* The app's headline: its question, and the project. */}
          <h1 className="text-center">
            <span>What should we build in </span>
            <span>fernpost</span>
          </h1>
        </StartHead>
      </div>
      <StartPanel
        projectId={projectId}
        start={start}
        onDraw={() => void send()}
        goalSoFar={() => goal}
        takesPlace={
          replaces
            ? { title: replaces.title, onCancel: () => host.openWork(replaces.workId) }
            : undefined
        }
      />
      {start.from?.kind === "template" ? null : (
        <MessageBox goal={goal} onChange={setGoal} onSend={() => void send()} />
      )}
    </main>
  );
}

function Screen({ shown }: { readonly shown: Shown }) {
  switch (shown.kind) {
    case "work":
      return <WorkPage workId={shown.workId} place={shown.place} />;
    case "project":
      return <ProjectScreen projectId={projectId} page={shown.page} template={shown.template} />;
    case "projects":
      return (
        <ProjectsPage
          projects={exampleProjects(shown.example)}
          away={exampleAway(shown.example)}
          isHere
          onOpen={() => host.openProject(projectId, "work")}
          onOpenFolder={() => undefined}
        />
      );
    case "schedules":
      return (
        <SchedulesPage
          schedules={exampleSchedules(shown.example)}
          away={[]}
          isHere
          onOpen={host.openWork}
          onTasks={() => undefined}
        />
      );
    case "chat":
      return <host.StepChat chatId={shown.chatId} show="everything" />;
    case "start":
      return shown.example === "start-no-agent" ? (
        <HostContext value={{ ...host, agents: [] }}>
          <StartExample replaces={null} />
        </HostContext>
      ) : (
        <StartExample key={shown.example} replaces={shown.example === "start-goal" ? old : null} />
      );
    case "parts":
      return <PartsPage />;
  }
}

function Examples() {
  const address = useSyncExternalStore(onAddress, () => location.search);
  const shown = readAddress(address);
  const dark = new URLSearchParams(address).has("dark");
  document.documentElement.classList.toggle("dark", dark);
  const example = exampleOf(address);
  return (
    <HostContext value={example === "ask-signed-out" ? { ...host, ...claudeSignedOut } : host}>
      <CallsContext value={callsOf(example)}>
        <div className="flex h-dvh bg-background text-foreground">
          <Sidebar shown={shown} />
          <div className="flex min-w-0 flex-1 flex-col">
            <Screen shown={shown} />
          </div>
        </div>
      </CallsContext>
    </HostContext>
  );
}

const root = document.getElementById("root");
if (root === null) throw new Error("The examples page has no root.");
createRoot(root).render(
  <StrictMode>
    <Examples />
  </StrictMode>,
);
