import type { AgentId } from "@combraton/drawing";

import type { Host, LineCommentsProps } from "../src/index.ts";
import { FakeAgentText } from "./fake-agent-text.tsx";
import { guarded, LeaveGuard } from "./fake-guard.tsx";
import { FakeChat, partlyLoaded, problemsOfChat } from "./fake-chat.tsx";
import { addressOf, exampleFor, exampleOf } from "./place.ts";
import { exampleChats } from "./projects.ts";
import { fakeKeys } from "./fake-keys.ts";
import { FakeRunLines } from "./fake-run-lines.tsx";
import { FakeWorkflowChat } from "./fake-workflow-chat.tsx";
import { projectId } from "./story.ts";

const letters: Readonly<Record<AgentId, string>> = {
  claude: "C",
  codex: "X",
  minimax: "M",
  gemini: "G",
};

// The app draws the same changes with its own field for a comment.
function FakeLineComments({ chatId, canSend, onChat, children }: LineCommentsProps) {
  if (!canSend) return children;
  return (
    <>
      <p className="text-sm">The app takes comments for {chatId} here.</p>
      <button type="button" onClick={onChat}>
        Go to the message
      </button>
      {children}
    </>
  );
}

const changes: Pick<Host, "Patch" | "LineComments" | "AgentText" | "WorkflowChat"> = {
  AgentText: FakeAgentText,
  WorkflowChat: FakeWorkflowChat,
  Patch: ({ patch }) => (
    <pre className="overflow-auto rounded-lg border p-3 font-mono text-xs">{patch}</pre>
  ),
  LineComments: FakeLineComments,
};

const efforts = [
  { effort: "low", name: "Low" },
  { effort: "medium", name: "Medium" },
  { effort: "high", name: "High" },
];

const agents: Host["agents"] = [
  { agent: "claude", models: [{ model: "claude-opus-5-6", name: "Opus 5.6", efforts }] },
  { agent: "codex", models: [{ model: "gpt-6-sol", name: "GPT-6 Sol" }] },
];

/** The agents of an app in which nobody has signed in to Claude Code. */
export const claudeSignedOut: Pick<Host, "agents" | "isSignedOut"> = {
  agents: agents.filter(({ agent }) => agent !== "claude"),
  isSignedOut: (agent) => agent === "claude",
};

const usual = { claude: "claude-opus-5-6", codex: "gpt-6-sol", minimax: null, gemini: null };

const ofProject: Pick<
  Host,
  "projectFolder" | "isProjectGone" | "ProjectChats" | "usualModel" | "usualEffort" | "worksWith"
> = {
  worksWith: (_projectId, { agent, model = usual[agent], effort }) => {
    if (model === null) return null;
    const isOffered = agent === "claude" && efforts.some((level) => level.effort === effort);
    return { model, ...(effort !== undefined && isOffered ? { effort } : {}) };
  },
  usualEffort: (_projectId, agent, model) => {
    const id = model ?? usual[agent];
    return id === null ? null : { model: id, effort: agent === "claude" ? "medium" : null };
  },
  usualModel: (_projectId, agent) =>
    ({ claude: "Claude Opus 5.6", codex: "GPT-6 Sol", minimax: null, gemini: null })[agent],
  isProjectGone: () => exampleOf(location.search) === "work-gone",
  projectFolder: (id) => `~/code/${id}`,
  ProjectChats: ({ children }) => children(exampleChats(exampleOf(location.search))),
};

const reached = {
  ...ofProject,
  keys: fakeKeys,
  typeIntoChat: () => undefined,
  look: { isDark: false, change: () => undefined },
  openSearch: () => undefined,
  PanelRoom: () => null,
};

const editors: Host["editors"] = {
  ready: [
    { id: "vscode", name: "VS Code" },
    { id: "file-manager", name: "Finder" },
  ],
  chosen: "vscode",
  choose: () => undefined,
  open: () => Promise.resolve(),
  openFolder: () => Promise.resolve(),
};

const waysOut = (go: (address: string) => void) => ({
  newChat: () => go(addressOf("start")),
  newWorkflow: () => go(addressOf("start")),
  openProjects: () => go(addressOf("projects")),
  openFolder: () => go(addressOf("projects")),
  leaveTemplate: () => guarded(null, () => go(addressOf(exampleFor("templates")))),
});

/** Stands in for the app. `go` changes the address of the examples page. */
export function fakeHost(go: (address: string) => void): Host {
  return {
    agents,
    isSignedOut: () => false,
    projectName: (id) => (id === projectId ? "Fernpost" : id),
    openChat: (chatId) => go(addressOf("chat", { chat: chatId })),
    openWork: (workId, place = {}) =>
      go(
        addressOf(workId, {
          page: place.page ?? null,
          run: place.runId ?? null,
          step: place.stepId ?? null,
          paths: place.paths ?? null,
          whole: place.whole ?? null,
        }),
      ),
    openProject: (_projectId, page, template) => {
      const place = template ? { template: template.id, step: template.stepId } : {};
      guarded(template?.id ?? null, () => go(addressOf(exampleFor(page), place)));
    },
    LeaveGuard,
    changeGoal: () => go(addressOf("start-goal")),
    openAgentSettings: () => go(addressOf("parts")),
    back: () => history.back(),
    ...reached,
    ...waysOut(go),
    isCovered: () => false,
    copyText: (text) => navigator.clipboard.writeText(text),
    PageHeader: ({ children }) => (
      <header className="@container flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2">
        {children}
      </header>
    ),
    AgentPicture: ({ agent }) => (
      <span className="font-mono text-[0.8125rem] font-semibold">{letters[agent]}</span>
    ),
    StepChat: FakeChat,
    RunLines: FakeRunLines,
    ChatTurnOf: ({ children }) => children(null),
    ChatProblems: ({ chatId, children }) =>
      children(problemsOfChat[chatId ?? ""] ?? [], !partlyLoaded.has(chatId ?? "")),
    homeFolder: null,
    editors,
    noEditors: "away",
    runsIn: "macApp",
    versions: (agent) => (agent === null ? "Combraton 0.0.0" : `Combraton 0.0.0, ${agent} 1.0.0`),
    ...changes,
  };
}
