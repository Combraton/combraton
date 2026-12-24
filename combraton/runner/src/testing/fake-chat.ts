import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { RunnerError } from "../errors.ts";
import type { AgentRequest, PersonSaid } from "../slot.ts";

/** What a made up agent can ask for. */
export type FakeRequest =
  | { readonly kind: "permission"; readonly title: string; readonly detail: string }
  | { readonly kind: "question"; readonly title: string };

/** The made up agent's side of its chat. */
export interface FakeChat {
  /** Shows a request to the person, and gives its id. */
  readonly ask: (request: FakeRequest) => Effect.Effect<string>;
  /** Waits until the person allowed or refused a permission. */
  readonly allowed: (requestId: string) => Effect.Effect<boolean>;
  /** The request was answered in the chat, ran out, or is not needed any more. */
  readonly withdraw: (requestId: string) => Effect.Effect<void>;
  /** The person writes something in the chat. */
  readonly personSays: (text: string) => Effect.Effect<void>;
}

interface Log {
  readonly sent: readonly AgentRequest[];
  readonly closed: ReadonlySet<string>;
  readonly ended: boolean;
}

type LogRef = SubscriptionRef.SubscriptionRef<Log>;
type Answers = Map<string, Deferred.Deferred<boolean>>;

const send = (log: LogRef, request: AgentRequest) =>
  SubscriptionRef.update(log, (all) => ({ ...all, sent: [...all.sent, request] }));

const close = (log: LogRef, requestId: string) =>
  SubscriptionRef.update(log, (all) => ({ ...all, closed: new Set([...all.closed, requestId]) }));

const makeChat = (
  key: string,
  log: LogRef,
  answers: Answers,
  personSaid: PersonSaid[],
): FakeChat => ({
  ask: Effect.fnUntraced(function* (request) {
    const requestId = `${key}/request-${answers.size + 1}`;
    answers.set(requestId, Deferred.makeUnsafe());
    yield* send(log, { ...request, requestId });
    return requestId;
  }),
  allowed: (requestId) => {
    const answer = answers.get(requestId);
    return answer === undefined ? Effect.die("Ask first.") : Deferred.await(answer);
  },
  withdraw: (requestId) =>
    close(log, requestId).pipe(Effect.andThen(send(log, { kind: "gone", requestId }))),
  personSays: (text) => Effect.sync(() => void personSaid.push({ text })),
});

const openOnes = ({ sent, closed }: Log) =>
  sent.filter(({ kind, requestId }) => kind !== "gone" && !closed.has(requestId));

/** Everything that one step asks: the agent's side in `chat`, the runner's side in the rest. */
export const makeFakeRequests = Effect.fnUntraced(function* (key: string) {
  const log = yield* SubscriptionRef.make<Log>({ sent: [], closed: new Set(), ended: false });
  const answers: Answers = new Map();
  const personSaid: PersonSaid[] = [];
  return {
    chat: makeChat(key, log, answers, personSaid),
    personSaid,
    /** What is open now, then what comes. */
    requests: SubscriptionRef.changes(log).pipe(
      Stream.takeUntil(({ ended }) => ended),
      Stream.mapAccum(
        () => 0,
        (count, all) =>
          [all.sent.length, count === 0 ? openOnes(all) : all.sent.slice(count)] as const,
      ),
    ),
    answer: Effect.fnUntraced(function* (requestId: string, allowed: boolean) {
      const all = yield* SubscriptionRef.get(log);
      const request = all.sent.find((one) => one.requestId === requestId);
      const waiting = answers.get(requestId);
      if (waiting === undefined || request?.kind !== "permission") {
        const message = "The agent does not ask for this permission.";
        return yield* new RunnerError({ why: "notFound", message });
      }
      if (all.ended || all.closed.has(requestId)) {
        return yield* new RunnerError({ why: "notNow", message: "This was answered already." });
      }
      yield* close(log, requestId);
      yield* Deferred.succeed(waiting, allowed);
    }),
    end: SubscriptionRef.update(log, (all) => ({ ...all, ended: true })),
  };
});
