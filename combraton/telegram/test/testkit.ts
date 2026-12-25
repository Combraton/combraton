// Telegram as the app runs it, with a made up Telegram server, a made up server of ours and a clock
// that stands still until a test moves it.
import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import {
  CallError,
  type CallInput,
  type TelegramView,
  type WorkRow,
  type WorkUpdate,
  type WorkView,
} from "@combraton/drawing/views";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";
import * as Scope from "effect/Scope";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import { BotKeyPlace, layer, migrations, Telegram, TelegramCalls } from "../src/index.ts";
import { receipt } from "./examples.ts";
import { ada, botKey, makeFakeTelegram, wrote } from "./fake-telegram.ts";

const rowOf = (work: WorkView): WorkRow => ({
  workId: work.workId,
  projectId: work.projectId,
  title: work.title,
  state: work.state,
  stepsDone: 0,
  steps: 3,
  requests: 0,
  requestIds: [],
  pausedRunIds: [],
  now: "",
  updatedAt: "",
  archived: false,
  startedFromChat: null,
  chats: [],
  heldChatIds: [],
});

/** One decision that reached our server. */
type Decided =
  | { readonly call: "answer"; readonly input: CallInput<"answer"> }
  | { readonly call: "continueRun"; readonly input: CallInput<"continueRun"> }
  | { readonly call: "endRun"; readonly input: CallInput<"endRun"> };

const whole = (work: WorkView): readonly WorkUpdate[] => [{ type: "whole", work }];
const small = ({ runs }: WorkView): readonly WorkUpdate[] =>
  runs.flatMap(({ steps, workflow: _workflow, ...run }): readonly WorkUpdate[] => [
    ...steps.map((step) => ({ type: "step", runId: run.runId, step }) as const),
    { type: "run", run },
  ]);

type Works = SubscriptionRef.SubscriptionRef<ReadonlyMap<string, WorkView>>;
type Behaviour = { refusal: CallError | null; small: boolean; archived: boolean; silent: boolean };

const watching = (works: Works, now: Behaviour) => ({
  watchAllWork: () =>
    now.silent
      ? Stream.never
      : SubscriptionRef.changes(works).pipe(
          Stream.map((all) => {
            const rows = [...all.values()].map(rowOf);
            return {
              type: "whole",
              rows: rows.map((row) => ({ ...row, archived: now.archived })),
            } as const;
          }),
        ),
  watchWork: ({ workId }: CallInput<"watchWork">) =>
    SubscriptionRef.changes(works).pipe(
      Stream.map((all) => all.get(workId)),
      Stream.filter((work) => work !== undefined),
      Stream.changes,
      Stream.mapAccum(
        () => false,
        (isThere, work) => [true, isThere && now.small ? small(work) : whole(work)] as const,
      ),
    ),
});

const makeFakeServer = Effect.gen(function* () {
  const works: Works = yield* SubscriptionRef.make<ReadonlyMap<string, WorkView>>(new Map());
  const decided: Decided[] = [];
  const now: Behaviour = {
    refusal: null,
    small: false,
    archived: false,
    silent: false,
  };
  const take = (one: Decided) =>
    Effect.suspend(() => {
      decided.push(one);
      return now.refusal === null ? Effect.succeed({}) : Effect.fail(now.refusal);
    });
  const calls = TelegramCalls.of({
    ...watching(works, now),
    answer: (input) => take({ call: "answer", input }),
    continueRun: (input) => take({ call: "continueRun", input }),
    endRun: (input) => take({ call: "endRun", input }),
    receipt: () => Effect.succeed(receipt),
  });
  return {
    calls,
    decided,
    refuseWith: (refusal: CallError | null) => {
      now.refusal = refusal;
    },
    /** Puts all work into the archive, for whoever asks from now on. */
    archive: () => {
      now.archived = true;
    },
    /** From now on, nobody learns which work there is. */
    sayNothing: () => {
      now.silent = true;
    },
    /** From now on, a change comes as the real server sends it: only what is new. */
    sendSmallUpdates: () => {
      now.small = true;
    },
    show: (work: WorkView) =>
      SubscriptionRef.update(works, (all) => new Map(all).set(work.workId, work)),
  };
});

/** Lets everything run that can run without the clock. */
const settle = Effect.gen(function* () {
  for (let turn = 0; turn < 300; turn++) yield* Effect.yieldNow;
});

/** Moves the clock second by second, so that whatever waits for one second can start the next. */
export const pass = Effect.fnUntraced(function* (seconds: number) {
  yield* settle;
  for (let second = 0; second < seconds; second++) {
    yield* TestClock.adjust("1 second");
    yield* settle;
  }
});

/** Makes a place where Telegram can be started and stopped, as the app is. */
export const makePlace = Effect.gen(function* () {
  const database = yield* Layer.build(NodeSqliteClient.layer({ filename: ":memory:" }));
  yield* Effect.all(Object.values(migrations), { discard: true }).pipe(Effect.provide(database));
  const telegram = makeFakeTelegram();
  const server = yield* makeFakeServer;
  const kept: { key: Redacted.Redacted | null } = { key: null };
  const keyPlace = BotKeyPlace.of({
    read: Effect.sync(() => kept.key),
    save: (key) => Effect.sync(() => void (kept.key = key)),
    remove: Effect.sync(() => void (kept.key = null)),
  });
  /** Starts it as the app does. The answer is the four calls of the page. */
  const open = Effect.gen(function* () {
    const scope = yield* Scope.make();
    yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));
    const built = yield* layer.pipe(
      Layer.provide(telegram.layer),
      Layer.provide(Layer.succeed(TelegramCalls, server.calls)),
      Layer.provide(Layer.succeed(BotKeyPlace, keyPlace)),
      Layer.provide(Layer.succeedContext(database)),
      Layer.buildWithScope(scope),
    );
    yield* settle;
    const page = Context.get(built, Telegram);
    const view = page.watchTelegram().pipe(
      Stream.runHead,
      Effect.map((head): TelegramView => Option.getOrThrow(head)),
    );
    return { ...page, view, close: Scope.close(scope, Exit.void) };
  });
  return { telegram, server, kept, open, sql: Context.get(database, SqlClient.SqlClient) };
});

/** The same place with the bot connected and Ada allowed. What was sent until then is forgotten. */
export const makeOpenPlace = Effect.gen(function* () {
  const place = yield* makePlace;
  const page = yield* place.open;
  yield* page.connectTelegram({ botKey });
  place.telegram.incoming.add(wrote(ada, "/start"));
  yield* pass(2);
  yield* page.allowTelegramAccount({ accountId: String(ada.id), allowed: true });
  yield* pass(1);
  place.telegram.asked.length = 0;
  return { ...place, page };
});

/** What `makeOpenPlace` gives. */
export type Place = Effect.Success<typeof makeOpenPlace>;

/** What the bot answered to each tap. */
export const said = ({ telegram }: Pick<Place, "telegram">) =>
  telegram.calls("answerCallbackQuery").map(({ body }) => body.text);
