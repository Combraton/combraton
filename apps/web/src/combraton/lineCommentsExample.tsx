// oxlint-disable combraton/no-untranslated-copy -- made up for tests
// For tests: the changes of a step, with the app's own comments on their lines.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import type { Host, LineCommentsProps } from "@combraton/web";
import { RegistryContext } from "@effect/atom-react";
import { StrictMode } from "react";

import { render } from "../../test/render";
import { useComposerDraftStore } from "../composerDraftStore";
import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import LineComments from "./LineComments";
import { registryWith } from "./sidebarExample";

type Files = LineCommentsProps["files"];

/** The difference of a file, from its lines. */
export const patchOf = (path: string, lines: string) =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${lines}`;

/** Two changed files, a new one without a line, and a picture. */
export const files: Files = [
  {
    path: "src/queue.ts",
    how: "changed",
    patch: patchOf("src/queue.ts", "@@ -1,2 +1,3 @@\n one\n-old line\n+new line\n+last line\n"),
  },
  {
    path: "db/outgoing.sql",
    how: "added",
    patch: patchOf("db/outgoing.sql", "@@ -0,0 +1 @@\n+a table\n"),
  },
  // Git says of such a file only that it is there.
  {
    path: "empty.txt",
    how: "added",
    patch: "diff --git a/empty.txt b/empty.txt\nnew file mode 100644\nindex 0000000..e69de29\n",
  },
  { path: "logo.png", how: "added", patch: null },
];

// What was typed is kept for each step, so each test has a step of its own.
let steps = 0;

interface Shown {
  readonly canSend?: boolean;
  /** Which chat of the step it is. "Redo" gives a step the next one. */
  readonly chat?: number;
}

const here = EnvironmentId.make("here");

const withChats = (threadIds: readonly ThreadId[], isThere: boolean) =>
  registryWith((seed) =>
    threadIds.map((id) =>
      seed(
        environmentThreadShells.threadShellAtom(scopeThreadRef(here, id)),
        isThere ? makeThreadFixture({ environmentId: here, id }) : null,
      ),
    ),
  );

const waitingIn = (threadRef: ScopedThreadRef) =>
  (useComposerDraftStore.getState().getComposerDraft(threadRef)?.reviewComments ?? []).map(
    ({ filePath, rangeLabel, text }) => [filePath, rangeLabel, text],
  );

/** Shows these files, strict as the app is. `change` shows others, or takes the screen away. */
export async function showChanges({
  isThere = true,
  width = 540,
  first = files,
}: {
  readonly isThere?: boolean;
  readonly width?: number;
  readonly first?: Files;
} = {}) {
  useComposerDraftStore.setState(useComposerDraftStore.getInitialState(), true);
  const step = `run-${(steps += 1)}:build`;
  const threadIds = [1, 2].map((chat) => ThreadId.make(`${step}-chat-${chat}`));
  const threadRefOf = (chat: number) => scopeThreadRef(here, threadIds[chat - 1]!);
  const registry = withChats(threadIds, isThere);
  const opened: string[] = [];
  const page = (now: Files | null, { canSend = true, chat = 1 }: Shown) => (
    <StrictMode>
      <RegistryContext value={registry}>
        <div className="flex h-[600px] flex-col gap-3" style={{ width }}>
          {now === null ? null : (
            <LineComments
              environmentId={here}
              chatId={threadRefOf(chat).threadId}
              step={step}
              files={now}
              canSend={canSend}
              onChat={() => opened.push("chat")}
            >
              <p>Only to read</p>
            </LineComments>
          )}
          <button type="button">Elsewhere</button>
        </div>
      </RegistryContext>
    </StrictMode>
  );
  const screen = await render(page(first, {}));
  return {
    screen,
    opened,
    change: (now: Files | null, shown: Shown = {}) => screen.rerender(page(now, shown)),
    threadRefOf,
    /** What the next message to the agent brings along. */
    waiting: () => waitingIn(threadRefOf(1)),
    waitingIn: (chat: number) => waitingIn(threadRefOf(chat)),
  };
}

/** The app's own comments for the page of an example, whose step has this chat. */
export function ownComments(chatId: string): Pick<Host, "LineComments"> {
  const registry = withChats([ThreadId.make(chatId)], true);
  return {
    LineComments: (props) => (
      <RegistryContext value={registry}>
        <LineComments environmentId={here} {...props} />
      </RegistryContext>
    ),
  };
}

/** Whether the browser would ask before it closes the page. */
export const asksBeforeClose = () =>
  !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
