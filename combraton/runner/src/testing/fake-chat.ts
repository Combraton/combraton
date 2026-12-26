import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { RunnerError } from "../errors.ts";
import type { AgentRequest, PersonSaid } from "../slot.ts";

/** What a made up agent can ask for. */
export type FakeRequest =
  | Omit<Extract<AgentRequest, { readonly kind: "permission" }>, "requestId">
  | Omit<Extract<AgentRequest, { readonly kind: "question" }>, "requestId">;

/** The made up agent's side of its chat. */
export interface FakeChat {
  /** Shows a request to the person, and gives its id. */
  readonly ask: (request: FakeRequest) => Effect.Effect<string>;
  /** Waits until the person allowed or refused a permission. */
  readonly allowed: (requestId: string) => Effect.Effect<boolean>;
  /** Waits until the person answered a question through the runner. */
  readonly answered: (requestId: string) => Effect.Effect<string>;
  /**
   * The request was answered in the chat, ran out, or is not needed any more. `answer` is what the
   * person said there.
   */
  readonly withdraw: (requestId: string, answer?: string) => Effect.Effect<void>;
  /** The person writes something in the chat. */
  readonly personSays: (text: string) => Effect.Effect<void>;
}

interface Log {
  readonly sent: readonly AgentRequest[];
  readonly closed: ReadonlySet<string>;
  readonly ended: boolean;
}

type LogRef = SubscriptionRef.SubscriptionRef<Log>;
interface Answer {
  readonly allowed: Deferred.Deferred<boolean>;
  readonly words: Deferred.Deferred<string>;
}
type Answers = Map<string, Answer>;

const send = (log: LogRef, request: AgentRequest) =>
  SubscriptionRef.update(log, (all) => ({ ...all, sent: [...all.sent, request] }));

const close = (log: LogRef, requestId: string) =>
  SubscriptionRef.update(log, (all) => ({ ...all, closed: new Set([...all.closed, requestId]) }));

const notAsked = (message: string) => Effect.fail(new RunnerError({ why: "notFound", message }));

const makeChat = (
  key: string,
  log: LogRef,
  answers: Answers,
  personSaid: PersonSaid[],
): FakeChat => ({
  ask: Effect.fnUntraced(function* (request) {
    const requestId = `${key}/request-${answers.size + 1}`;
    answers.set(requestId, { allowed: Deferred.makeUnsafe(), words: Deferred.makeUnsafe() });
    yield* send(log, { ...request, requestId });
    return requestId;
  }),
  allowed: (requestId) => {
    const answer = answers.get(requestId);
    return answer === undefined ? Effect.die("Ask first.") : Deferred.await(answer.allowed);
  },
  answered: (requestId) => {
    const answer = answers.get(requestId);
    return answer === undefined ? Effect.die("Ask first.") : Deferred.await(answer.words);
  },
  withdraw: (requestId, answer) =>
    close(log, requestId).pipe(
      Effect.andThen(
        send(log, { kind: "gone", requestId, ...(answer === undefined ? {} : { answer }) }),
      ),
    ),
  personSays: (text) => Effect.sync(() => void personSaid.push({ text })),
});

const openOnes = ({ sent, closed }: Log) =>
  sent.filter(({ kind, requestId }) => kind !== "gone" && !closed.has(requestId));

const makeClosing = (log: LogRef, answers: Answers) => ({
  requestWith: Effect.fnUntraced(function* (requestId: string) {
    return (yield* SubscriptionRef.get(log)).sent.find((one) => one.requestId === requestId);
  }),
  /** Closes a request that is still open, and gives what waits for its answer. */
  take: Effect.fnUntraced(function* ({ requestId }: AgentRequest) {
    const all = yield* SubscriptionRef.get(log);
    const waiting = answers.get(requestId);
    if (waiting === undefined || all.ended || all.closed.has(requestId)) {
      return yield* new RunnerError({ why: "notNow", message: "This was answered already." });
    }
    yield* close(log, requestId);
    return waiting;
  }),
});

/** Everything that one step asks: the agent's side in `chat`, the runner's side in the rest. */
export const makeFakeRequests = Effect.fnUntraced(function* (key: string) {
  const log = yield* SubscriptionRef.make<Log>({ sent: [], closed: new Set(), ended: false });
  const answers: Answers = new Map();
  const personSaid: PersonSaid[] = [];
  const { requestWith, take } = makeClosing(log, answers);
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
      const request = yield* requestWith(requestId);
      if (request?.kind !== "permission") {
        return yield* notAsked("The agent does not ask for this permission.");
      }
      yield* Deferred.succeed((yield* take(request)).allowed, allowed);
    }),
    say: Effect.fnUntraced(function* (requestId: string, text: string) {
      const request = yield* requestWith(requestId);
      const isOffered =
        request?.kind === "question" && request.answers?.some((one) => one.say === text);
      if (request?.kind !== "question" || (!isOffered && request.canSay !== true)) {
        return yield* notAsked("The agent does not take this answer.");
      }
      const { words } = yield* take(request);
      personSaid.push({ text, asked: request.title });
      yield* Deferred.succeed(words, text);
    }),
    end: SubscriptionRef.update(log, (all) => ({ ...all, ended: true })),
  };
});
