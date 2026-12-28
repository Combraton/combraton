// What the person reads when an agent ends in trouble.
import { StepRunner } from "@combraton/runner";
import {
  CommandId,
  type OrchestrationV2Run,
  ProviderDriverKind,
  ProviderSessionId,
  ThreadId,
} from "@combraton-base/contracts";
import { makeProviderFailure } from "@combraton-base/provider-core/server/failure";
import { ProviderAdapterEventStreamError } from "@combraton-base/provider-core/server/ProviderAdapter";
import { describe, expect, it } from "@effect/vitest";
import { CodexAppServerProcessExitedError } from "effect-codex-app-server/errors";
import { AcpProcessExitedError, AcpRequestError } from "effect-acp/errors";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { answerSchema, kindOf } from "./stepEnd.ts";
import { doStep, said, step, withTurns } from "./stepRunnerTestkit.ts";

const streamClosed = new ProviderAdapterEventStreamError({
  driver: ProviderDriverKind.make("codex"),
  providerSessionId: ProviderSessionId.make("session"),
});
const signIn = new AcpRequestError({ code: -32000, errorMessage: "auth" });
const noAccess = new AcpProcessExitedError({ code: 1, stderr: "EPERM: operation not permitted" });

describe("the model that an agent worked with", () => {
  it.live.each<[string, string | undefined, string | undefined]>([
    ["is another one, and its program says so", "gpt-5.9", "gpt-5.9"],
    ["is the one that was asked for", "gpt-6-luna", undefined],
    ["is the same in other words", "GPT-6-Luna[1m]", undefined],
    ["is not told", undefined, undefined],
  ])("at the end of a step: %s", ([, reported, expected]) =>
    withTurns(
      (handBack) => [
        ({ chatId }) =>
          handBack(chatId, { result: "Did it", notes: [] }).pipe(
            Effect.as({ said: "Fine.", ...(reported && { model: reported }) }),
          ),
      ],
      Effect.fnUntraced(function* (folder) {
        const { end } = yield* doStep(step(folder, { model: "gpt-6-luna" }));
        expect([end.outcome, end.workedWith]).toEqual(["done", expected]);
      }),
    ),
  );
});

describe("what an agent is asked to hand back", () => {
  it("has normal fields for what it did not check and for files outside", () => {
    for (const kind of ["agent", "review"] as const) {
      const schema = answerSchema(kind);
      expect(schema.required).toEqual(expect.arrayContaining(["notChecked", "made"]));
      expect(JSON.stringify(schema)).toContain("What you could not look at or check");
    }
  });

  // Whether a step was a review is read from the schema that it was given.
  it("names a verdict only for a review", () => {
    const kindIn = (kind: "agent" | "review") =>
      kindOf({ outputSchema: answerSchema(kind) } as OrchestrationV2Run);
    expect([kindIn("agent"), kindIn("review")]).toEqual(["agent", "review"]);
  });

  it.live("comes back as the end of the step", () =>
    withTurns(
      (handBack) => [
        ({ chatId }) =>
          handBack(chatId, {
            result: "Looked at two files",
            notes: [],
            notChecked: ["The queue was not reachable"],
            made: [{ path: "~/plan.md", what: "the plan" }],
            verdict: "approved",
            mustChange: "",
          }).pipe(Effect.as({ said: "Fine." })),
      ],
      Effect.fnUntraced(function* (folder) {
        const { end } = yield* doStep(step(folder, { kind: "review", files: "reads" }));
        expect(end).toMatchObject({
          outcome: "done",
          verdict: "approved",
          notChecked: ["The queue was not reachable"],
          made: [{ path: "~/plan.md", what: "the plan" }],
        });
      }),
    ),
  );

  it.live("is refused without the two lists, and the agent can hand it in again", () => {
    const handedIn = Deferred.makeUnsafe<void>();
    return withTurns(
      () => [() => Effect.as(Deferred.await(handedIn), said)],
      Effect.fnUntraced(function* (folder) {
        const runner = yield* StepRunner;
        const threads = yield* ThreadManagement.ThreadManagementService;
        const handle = yield* runner.startStep(step(folder));
        // As the tool of the agent does it. The test kit would fill the lists in.
        const handIn = (name: string, value: object) =>
          threads.submitRunOutput({
            threadId: ThreadId.make(handle.chatId),
            commandId: CommandId.make(name),
            json: JSON.stringify(value),
          });
        const answer = { result: "Looked at two files", notes: [] };
        const refused = yield* Effect.flip(handIn("without", answer));
        expect(refused).toMatchObject({ _tag: "ThreadManagementRunOutputRejectedError" });
        // The agent is told what is missing, from the cause.
        expect(String("cause" in refused && refused.cause)).toMatch(/notChecked[^]*made/);
        yield* handIn("with", { ...answer, notChecked: ["The queue"], made: [] });
        yield* Deferred.succeed(handedIn, undefined);
        const end = yield* runner.waitForStep(handle);
        expect(end).toMatchObject({ outcome: "done", notChecked: ["The queue"], made: [] });
      }),
    );
  });
});

describe("trouble", () => {
  // The words are what each agent really says.
  it.live.each([
    ["usage_limit", "You've hit your session limit · resets 3pm", "limitReached"],
    ["provider_error", "Not logged in · Please run /login", "signedOut"],
    ["transport_error", "Claude Code process exited with code 137", "crashed"],
    ["provider_error", "The model is overloaded", "agentFailed"],
  ] as const)("%s, %s: %s", ([kind, message, why]) =>
    withTurns(
      () => [() => Effect.succeed({ failure: { class: kind, message } })],
      Effect.fnUntraced(function* (folder) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "failed", why });
        expect(end.reason).toMatch(/\w+/);
      }),
    ),
  );

  // The sentences come from the app's own code, so that an update of it that changes them fails here.
  it.live.each([
    ["crashed", /^Codex broke off/, streamClosed],
    ["crashed", /^Codex broke off/, new CodexAppServerProcessExitedError({ code: 137 })],
    ["crashed", /^Codex broke off/, new AcpProcessExitedError({ code: 1 })],
    ["signedOut", /^Codex is signed out/, signIn],
    ["agentFailed", /“Files and Folders”/, noAccess],
    ["agentFailed", /^Codex ended with an error/, new Error("no words for the person")],
  ] as const)("%s, %s: a failure in the app's own words is told in ours", ([why, reason, cause]) =>
    withTurns(
      () => [() => Effect.succeed({ failure: makeProviderFailure({ cause }) })],
      Effect.fnUntraced(function* (folder) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "failed", why });
        expect(end.reason).toMatch(reason);
        expect(end.reason).not.toMatch(/provider|\bturn\b|server logs/i);
      }),
    ),
  );

  it.live.each([
    "413 Too Large",
    "Claude stopped: the prompt exceeds the model's context window. Run /compact or start a new thread.",
    "Claude stopped: the context refilled too quickly after compaction.",
  ])("says what to do when a chat became too long, in our words: %s", (message) =>
    withTurns(
      () => [() => Effect.succeed({ failure: makeProviderFailure({ message }) })],
      Effect.fnUntraced(function* (folder) {
        const { end } = yield* doStep(step(folder));
        const reason = "The chat with Codex has become too long. Redo the step to start a new one.";
        expect(end).toMatchObject({ why: "agentFailed", reason });
      }),
    ),
  );

  it.live("says so when an agent is not set up", () =>
    withTurns(
      () => [],
      Effect.fnUntraced(function* (folder) {
        const error = yield* Effect.flip(doStep(step(folder, { agent: "claude" })));
        expect(error).toMatchObject({ message: "Claude Code is not set up in the settings." });
      }),
    ),
  );
});
