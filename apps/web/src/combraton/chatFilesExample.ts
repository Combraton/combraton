// A normal chat whose answers changed files, as the made up server of the whole app tells it.
import {
  CheckpointId,
  CheckpointRef,
  CheckpointScopeId,
  NodeId,
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2Checkpoint,
  type OrchestrationV2ThreadStreamItem,
  RunId,
  type ServerConfig,
  ThreadId,
} from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import {
  answerRpc,
  type FakeDriver,
  fakeDriver,
  type FakeThread,
  threadWithHistory,
} from "../../test/fakeEnvironment";

/** What one answer changed: the text that git gives for each file, by its path. */
export interface Turn {
  readonly patches: Readonly<Record<string, string>>;
  /** "missing" where nobody could count, as in a folder without git. */
  readonly status?: OrchestrationV2Checkpoint["status"];
  /** All files of the answer, when only some of them are told by name. */
  readonly count?: number;
}

/** The change of a file with these lines, as git writes it. */
export const patchOf = (path: string, lines: string) =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${lines}`;

const linesWith = (sign: string, patch: string) =>
  patch.split("\n").filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3)))
    .length;

const checkpointOf = (chat: string, index: number, turn: Turn): OrchestrationV2Checkpoint => {
  const files = Object.entries(turn.patches).map(([path, patch]) => ({
    path,
    kind: "modified",
    additions: linesWith("+", patch),
    deletions: linesWith("-", patch),
  }));
  return {
    id: CheckpointId.make(`${chat}-checkpoint-${index}`),
    threadId: ThreadId.make(chat),
    scopeId: CheckpointScopeId.make(`${chat}-scope`),
    runId: RunId.make(`${chat}-run-${index}`),
    nodeId: NodeId.make(`${chat}-node-${index}`),
    parentCheckpointId: null,
    ordinalWithinScope: index + 1,
    appRunOrdinal: index + 1,
    ref: CheckpointRef.make(`${chat}-ref-${index}`),
    status: turn.status ?? "ready",
    files,
    ...(turn.count === undefined
      ? {}
      : { filesTotal: { count: turn.count, additions: 900, deletions: 80 } }),
    capturedAt: DateTime.makeUnsafe(Date.UTC(2026, 2, 17, 10, 5 + index)),
  };
};

/** A chat with `count` answers. The person wrote the messages 12 minutes apart, from 09:52 on. */
export function chatWith(chat: string, count: number): FakeThread {
  const thread = threadWithHistory(chat, count);
  const items = thread.items.map((item, index) => {
    const at = DateTime.makeUnsafe(new Date(2026, 2, 17, 9, 52 + 12 * Math.floor(index / 2)));
    return { ...item, startedAt: at, completedAt: at, updatedAt: at };
  });
  // oxlint-disable-next-line combraton/no-untranslated-copy -- the title of a made-up chat, not words of the app
  return { ...thread, title: "Make the receipt email shorter", items };
}

const withPrograms = <Config extends ServerConfig>(config: Config): Config => ({
  ...config,
  availableEditors: ["vscode", "file-manager"],
});

/** The made up server on a computer that has VS Code and Finder. */
export const driverWithPrograms: FakeDriver = {
  ...fakeDriver,
  connect: (entry) =>
    fakeDriver.connect(entry).pipe(
      Effect.map(({ session, ...lease }) => ({
        ...lease,
        session: {
          ...session,
          initialConfig: session.initialConfig.pipe(Effect.map(withPrograms)),
          subscribeServerConfig: (...input: Parameters<typeof session.subscribeServerConfig>) =>
            session
              .subscribeServerConfig(...input)
              .pipe(
                Stream.map((item) =>
                  item.type === "snapshot" ? { ...item, config: withPrograms(item.config) } : item,
                ),
              ),
        },
      })),
    ),
};

/** Lets the server open files. `opened` is what it was asked to open. */
export function opensFiles() {
  const opened: unknown[] = [];
  const answer = answerRpc("combraton.openInProgram", (input) =>
    Effect.sync(() => (opened.push(input), {})),
  );
  return { opened, [Symbol.dispose]: () => answer[Symbol.dispose]() };
}

type Follow = (input: object) => Stream.Stream<OrchestrationV2ThreadStreamItem>;

/** Lets the server tell from now on what the answers of `chat` changed. `asked` are its questions. */
export async function answersChange(chat: string, first: readonly Turn[]) {
  let turns = first;
  const method = ORCHESTRATION_V2_WS_METHODS.subscribeThread;
  const { session } = await Effect.runPromise(
    Effect.scoped(fakeDriver.connect({ target: {} } as never)),
  );
  // oxlint-disable-next-line combraton/no-rpc-permission-bypass -- the made up server's own answer, which has no permissions; the compiler knows only the calls of the real one
  const follow = (session.client as unknown as Record<string, Follow>)[method]!;
  const news = Effect.runSync(Queue.unbounded<OrchestrationV2ThreadStreamItem>());
  const told = (item: OrchestrationV2ThreadStreamItem): OrchestrationV2ThreadStreamItem =>
    item.kind !== "snapshot"
      ? item
      : {
          ...item,
          projection: {
            ...item.projection,
            checkpoints: turns.map((turn, index) => checkpointOf(chat, index, turn)),
          },
        };
  const asked: object[] = [];
  const diff = (input: { readonly fromTurnCount?: number; readonly toTurnCount: number }) =>
    Effect.sync(() => {
      asked.push(input);
      const { fromTurnCount = 0, toTurnCount } = input;
      const text = Object.values(turns[toTurnCount - 1]?.patches ?? {}).join("");
      return { threadId: ThreadId.make(chat), fromTurnCount, toTurnCount, diff: text };
    });
  const answers = [
    answerRpc(method, (input: object) =>
      Stream.merge(follow(input).pipe(Stream.map(told)), Stream.fromQueue(news)),
    ),
    answerRpc(ORCHESTRATION_V2_WS_METHODS.getTurnDiff, diff),
    answerRpc(ORCHESTRATION_V2_WS_METHODS.getFullThreadDiff, diff),
  ];
  return {
    asked,
    /** The same chat, whose answers changed something else. */
    tell: async (next: readonly Turn[]) => {
      turns = next;
      const now = follow({ threadId: ThreadId.make(chat) }).pipe(Stream.take(2), Stream.runCollect);
      const items = [...(await Effect.runPromise(now))].map(told);
      Effect.runSync(Queue.offerAll(news, items));
    },
    [Symbol.dispose]: () => {
      for (const answer of answers) answer[Symbol.dispose]();
    },
  };
}
