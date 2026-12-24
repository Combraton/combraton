import type { AgentId } from "@combraton/drawing";

import type { Host } from "../src/index.ts";
import { addressOf } from "./place.ts";
import { projectId } from "./story.ts";

const letters: Readonly<Record<AgentId, string>> = {
  claude: "C",
  codex: "X",
  minimax: "M",
  gemini: "G",
};

function FakeChat({ chatId }: { readonly chatId: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 text-sm">
      <p className="self-end rounded-lg bg-secondary px-3 py-2">Build it to the approved plan.</p>
      <p>I will add a queue with one row per parcel and event.</p>
      <p className="mt-auto rounded-lg border px-3 py-2 text-muted-foreground">
        The app shows its own chat here ({chatId}).
      </p>
    </div>
  );
}

/** Stands in for the app. `go` changes the address of the examples page. */
export function fakeHost(go: (address: string) => void): Host {
  return {
    agents: [
      { agent: "claude", models: [{ model: "claude-opus-5-6", name: "Opus 5.6" }] },
      { agent: "codex", models: [{ model: "gpt-6-sol", name: "GPT-6 Sol" }] },
    ],
    projectName: (id) => (id === projectId ? "Fernpost" : id),
    openChat: (chatId) => go(addressOf("chat", { chat: chatId })),
    openWork: (workId, place = {}) =>
      go(
        addressOf(workId, {
          page: place.page ?? null,
          run: place.runId ?? null,
          step: place.stepId ?? null,
        }),
      ),
    openProject: (_projectId, page) => go(addressOf(page)),
    openAgentSettings: () => go(addressOf("parts")),
    back: () => history.back(),
    copyText: (text) => navigator.clipboard.writeText(text),
    PageHeader: ({ children }) => (
      <header className="flex h-12 shrink-0 items-center gap-3 border-b px-4">{children}</header>
    ),
    AgentPicture: ({ agent }) => (
      <span className="flex size-4 items-center justify-center rounded-sm bg-secondary text-2xs">
        {letters[agent]}
      </span>
    ),
    StepChat: FakeChat,
    Patch: ({ patch }) => (
      <pre className="overflow-auto rounded-lg border p-3 font-mono text-xs">{patch}</pre>
    ),
  };
}
