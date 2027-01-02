// The whole app at one address, with made up chats and the work of the examples, for tests that look
// at a page together with the app's own parts. The test itself puts in `fakeDriver`.
import "../index.css";

import { createBrowserHistory, createMemoryHistory } from "@tanstack/react-router";
import {
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2ShellStreamItem,
  type OrchestrationV2ThreadStreamItem,
} from "@combraton-base/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@combraton-base/contracts/settings";
import type { WorkRow, WorkView } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import type * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { page } from "vite-plus/test/browser";

import { AppRoot } from "../AppRoot";
import { __setClientSettingsForTests } from "../hooks/useSettings";
import { getRouter } from "../router";
import {
  answerRpc,
  ENVIRONMENT_ID,
  fakeDriver,
  type FakeThread,
  installFakeEnvironment,
  PROJECT_ID,
} from "../../test/fakeEnvironment";
import { render } from "../../test/render";

/** The addresses of a chat, of its drawing and of a piece of work. */
export const addressOf = {
  chat: (chatId: string) => `/${ENVIRONMENT_ID}/${chatId}`,
  drawing: (chatId: string) => `/drawing/${ENVIRONMENT_ID}/${chatId}`,
  work: (workId: string) => `/work/${ENVIRONMENT_ID}/${workId}`,
  project: (page: string) => `/project/${ENVIRONMENT_ID}/${PROJECT_ID}/${page}`,
};

const calls = callsOf("question");

// Everything in the examples, in the one project of the made up server.
function rowsOf(names: readonly string[], change: (row: WorkRow) => WorkRow): readonly WorkRow[] {
  const found: WorkRow[] = [];
  calls.watchAllWork(
    {},
    (update) => void (update.type === "whole" && found.push(...update.rows)),
    () => undefined,
  );
  return found
    .filter(({ workId }) => names.includes(workId))
    .map((row) => change({ ...row, projectId: PROJECT_ID }));
}

/** The piece of work `workId` of the examples. */
function workOf(workId: string): WorkView {
  const found: WorkView[] = [];
  calls.watchWork(
    { workId },
    (update) => void (update.type === "whole" && found.push(update.work)),
    () => undefined,
  );
  const [work] = found;
  if (work === undefined) throw new Error(`There is no example "${workId}".`);
  return { ...work, projectId: PROJECT_ID };
}

// What the pages of a project ask for. The calls after them are those that save.
const ofProject = [
  "listMemory",
  "listTemplates",
  "getProject",
  "projectWork",
  "saveDrawingRules",
  "saveProjectSetup",
  "saveTemplate",
  "saveMemory",
] as const;

const setup = callsOf("setup");
const pagesOfProject: Pick<Calls, (typeof ofProject)[number]> = {
  ...setup,
  getProject: async (input) => ({ ...(await setup.getProject(input)), projectId: PROJECT_ID }),
};

const forEver = <Update,>(first: Update) => Stream.concat(Stream.make(first), Stream.never);

interface Given {
  readonly threads: readonly FakeThread[];
  /** The examples that its server has. */
  readonly works?: readonly string[];
  /** Another name for every piece of work. */
  readonly title?: string;
  /** What the rows of its work show at first. */
  readonly row?: Partial<WorkRow>;
  readonly width?: number;
  readonly height?: number;
  readonly scratchWorkspaceRoot?: string;
  /** Projects beside its first one, each in the folder "/workspace/<title>". */
  readonly extraProjects?: NonNullable<
    Parameters<typeof installFakeEnvironment>[1]
  >["extraProjects"];
  /** The browser's own history, with its Back, in the place of one in memory. */
  readonly inBrowser?: boolean;
  /** What it answers differently on the pages of a project. */
  readonly project?: Partial<Pick<Calls, (typeof ofProject)[number]>>;
  /** What the person has set differently. */
  readonly settings?: Partial<typeof DEFAULT_CLIENT_SETTINGS>;
}

const firstRows = ({ works = [], title, row }: Given) =>
  rowsOf(works, (one) => ({ ...one, ...(title === undefined ? {} : { title }), ...row }));

type Rows = SubscriptionRef.SubscriptionRef<readonly WorkRow[]>;

// What the server says, until the test is over. `sent` gets the answers that the person gives.
function serverOf(
  { threads, title, scratchWorkspaceRoot, extraProjects = [], project }: Given,
  rows: Rows,
  sent: unknown[],
) {
  const named = title === undefined ? {} : { title };
  const folder = scratchWorkspaceRoot === undefined ? {} : { scratchWorkspaceRoot };
  return [
    installFakeEnvironment(threads, { acceptCommands: true, extraProjects, ...folder }),
    answerRpc("combraton.watchAllWork", () =>
      SubscriptionRef.changes(rows).pipe(Stream.map((now) => ({ type: "whole", rows: now }))),
    ),
    answerRpc("combraton.watchWork", ({ workId }: { readonly workId: string }) =>
      forEver({ type: "whole", work: { ...workOf(workId), ...named } }),
    ),
    answerRpc("combraton.answer", (input: unknown) =>
      Effect.sync(() => {
        sent.push(input);
        return {};
      }),
    ),
    ...ofProject.map((name) =>
      answerRpc(`combraton.${name}`, (input) =>
        Effect.promise(() => ({ ...pagesOfProject, ...project })[name](input)),
      ),
    ),
  ];
}

/** What the made up server sends whoever follows `method`. */
async function streamOf<Item>(method: string) {
  type Follow = (input: object) => Stream.Stream<Item>;
  const { session } = await Effect.runPromise(
    Effect.scoped(fakeDriver.connect({ target: {} } as never)),
  );
  // oxlint-disable-next-line combraton/no-rpc-permission-bypass -- the made up server's own answer, which has no permissions; the compiler knows only the calls of the real one
  return (session.client as unknown as Record<string, Follow>)[method]!;
}

/** Lets the made up server say with every chat in its list that the last answer was over at `time`. */
export async function answersOverAt(time: () => DateTime.Utc) {
  const method = ORCHESTRATION_V2_WS_METHODS.subscribeShell;
  const follow = await streamOf<OrchestrationV2ShellStreamItem>(method);
  const withTime = (item: OrchestrationV2ShellStreamItem): OrchestrationV2ShellStreamItem => {
    if (item.kind !== "snapshot") return item;
    const threads = item.snapshot.threads.map((chat) => ({
      ...chat,
      latestRunCompletedAt: time(),
    }));
    return { ...item, snapshot: { ...item.snapshot, threads } };
  };
  return answerRpc(method, (input: object) => follow(input).pipe(Stream.map(withTime)));
}

/** Lets the made up server send a chat again, as it is now, while its page is open. */
export async function chatThatGoesOn() {
  const method = ORCHESTRATION_V2_WS_METHODS.subscribeThread;
  const follow = await streamOf<OrchestrationV2ThreadStreamItem>(method);
  const news = Effect.runSync(Queue.unbounded<OrchestrationV2ThreadStreamItem>());
  const answer = answerRpc(method, (input: object) =>
    Stream.merge(follow(input), Stream.fromQueue(news)),
  );
  return {
    goOn: async (chat: FakeThread) => {
      installFakeEnvironment([chat], { acceptCommands: true });
      const now = follow({ threadId: chat.id }).pipe(Stream.take(2), Stream.runCollect);
      Effect.runSync(Queue.offerAll(news, await Effect.runPromise(now)));
    },
    [Symbol.dispose]: () => answer[Symbol.dispose](),
  };
}

// The page's own address changes with it, so the one of the test comes back at the end.
function historyAt(address: string, inBrowser: boolean) {
  if (!inBrowser) return createMemoryHistory({ initialEntries: [address] });
  const before = window.location.href;
  window.history.pushState(null, "", address);
  const history = createBrowserHistory();
  const destroy = history.destroy.bind(history);
  return Object.assign(history, {
    destroy: () => {
      destroy();
      window.history.pushState(null, "", before);
    },
  });
}

/** Opens the app at `address`, in a window of 1440 by 900 if the test does not say another. */
export async function wholeApp(address: string, given: Given) {
  await page.viewport(given.width ?? 1440, given.height ?? 900);
  const sent: unknown[] = [];
  const rows: Rows = await Effect.runPromise(SubscriptionRef.make(firstRows(given)));
  const answers = serverOf(given, rows, sent);
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    ...given.settings,
  });
  const history = historyAt(address, given.inBrowser ?? false);
  const router = getRouter(history);
  await router.load();
  const screen = await render(<AppRoot router={router} />, { router: false });
  const close = screen[Symbol.asyncDispose].bind(screen);
  return Object.assign(screen, {
    router,
    sent,
    /** Lets every row of work show something else from now on. */
    changeRows: (change: Partial<WorkRow>, title = (row: WorkRow) => row.title) =>
      Effect.runPromise(
        SubscriptionRef.update(rows, (now) =>
          now.map((row) => ({ ...row, title: title(row), ...change })),
        ),
      ),
    [Symbol.asyncDispose]: async () => {
      await close();
      history.destroy();
      for (const answer of answers.toReversed()) answer[Symbol.dispose]();
    },
  });
}
