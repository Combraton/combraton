import * as NodeServices from "@effect/platform-node/NodeServices";
import { RunFolders, type StartStep, StepRunner } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { describeSlot, slotBriefs } from "../../../../combraton/runner/test/slot-suite.ts";
import type { MadeUpAgent, MadeUpEnd } from "./agentTestkit.ts";
import { layerFolders, makeProject, read, write } from "./folderTestkit.ts";
import { type HandBack, layerStepRunnerWith } from "./stepRunnerTestkit.ts";

const said: MadeUpEnd = { said: "That is all." };
const nothing = { notes: [] };

/** An agent that does what the slot suite asks for, and hands its results back as data. */
const obedient =
  (handBack: HandBack): MadeUpAgent =>
  ({ chatId, folder, text, mayI }) => {
    const answer = (value: object) =>
      handBack(chatId, { ...nothing, ...value }).pipe(Effect.as(said));
    const [brief = ""] = Object.values(slotBriefs).filter((one) => text.startsWith(one));
    switch (brief) {
      case slotBriefs.writes:
        return Effect.suspend(() => {
          write(folder, "started.txt", `${read(folder, "started.txt") ?? ""}started\n`);
          return answer({ result: "Wrote the file" });
        });
      case slotBriefs.waits:
        return Effect.never;
      case slotBriefs.crashes:
        // What the app makes of an agent whose process was killed.
        return Effect.succeed({
          failure: { class: "transport_error", message: "Claude Code process terminated" },
        });
      case slotBriefs.asks:
        return Effect.gen(function* () {
          if (!(yield* mayI("touch permitted.txt")))
            return yield* answer({ result: "Was refused" });
          write(folder, "permitted.txt", "yes\n");
          return yield* answer({ result: "Made it" });
        });
      case slotBriefs.approves:
        return answer({ result: "Looks good", verdict: "approved", mustChange: "" });
      case slotBriefs.sendsBack:
        return answer({
          result: "Found a problem",
          verdict: "sendBack",
          mustChange: "The file needs a title",
        });
      default:
        return Effect.succeed(said);
    }
  };

const makeRepository = makeProject().pipe(
  Effect.map(({ folder }) => folder),
  Effect.provide(layerFolders),
);

describeSlot({
  name: "the runner of the app",
  layer: layerStepRunnerWith(obedient),
  makeRepository,
  restore: (how) =>
    RunFolders.pipe(
      Effect.flatMap((folders) => folders.restore(how)),
      Effect.provide(layerFolders),
      Effect.catchTags({
        PlatformError: Effect.die,
        MigrationError: Effect.die,
        SqlError: Effect.die,
      }),
    ),
});

const step = (folder: string, change: Partial<StartStep> = {}): StartStep => ({
  key: "run-1/build/1",
  kind: "agent",
  folder,
  title: "Build",
  agent: "codex",
  brief: "Build it",
  files: "changes",
  ...change,
});

/** Runs a test with an agent that is told what to do by the number of its turn. */
const withTurns = <E>(
  turns: (handBack: HandBack) => readonly MadeUpAgent[],
  test: (
    folder: string,
    texts: readonly string[],
  ) => Effect.Effect<void, E, StepRunner | Scope.Scope | NodeServices.NodeServices>,
) => {
  const texts: string[] = [];
  const layer = layerStepRunnerWith((handBack) => {
    const agents = turns(handBack);
    return (turn) => {
      texts.push(turn.text);
      return agents[texts.length - 1]?.(turn) ?? Effect.succeed(said);
    };
  });
  return makeRepository.pipe(
    Effect.flatMap((folder) => test(folder, texts)),
    Effect.provide(layer.pipe(Layer.provideMerge(NodeServices.layer))),
  );
};

const doStep = Effect.fnUntraced(function* (input: StartStep) {
  const runner = yield* StepRunner;
  const handle = yield* runner.startStep(input);
  return { handle, end: yield* runner.waitForStep(handle) };
});

describe("the answer of an agent", () => {
  it.live("is asked for once more in the same chat, and counts then", () =>
    withTurns(
      (handBack) => [
        () => Effect.succeed({ said: "I forgot the tool." }),
        ({ chatId }) =>
          handBack(chatId, { ...nothing, result: "Built it" }).pipe(Effect.as({ said: "Here." })),
      ],
      Effect.fnUntraced(function* (folder, texts) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "done", result: "Built it" });
        expect(end.said).toBe("I forgot the tool.\n\nHere.");
        expect(texts).toHaveLength(2);
        expect(texts[0]).toMatch(/^Build it/);
        expect(texts[1]).toMatch(/^You ended without handing back the result/);
      }),
    ),
  );

  it.live("is not asked for a third time", () =>
    withTurns(
      () => [],
      Effect.fnUntraced(function* (folder, texts) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "failed", why: "noResult" });
        expect(texts).toHaveLength(2);
      }),
    ),
  );
});

describe("the changed files", () => {
  it.live("of a later round are only its own, also when others worked in between", () =>
    withTurns(
      (handBack) => {
        const reads: MadeUpAgent = ({ chatId }) =>
          handBack(chatId, { ...nothing, result: "Read it" }).pipe(Effect.as(said));
        return [reads, reads];
      },
      Effect.fnUntraced(function* (folder) {
        const first = yield* doStep(step(folder));
        expect(first.end.changedFiles).toEqual([]);
        write(folder, "from another step é.txt", "new\n");
        const again = step(folder, { key: "run-1/build/2", chatId: first.handle.chatId });
        const second = yield* doStep(again);
        expect(second.handle.chatId).toBe(first.handle.chatId);
        expect(second.end.changedFiles).toEqual([]);
      }),
    ),
  );
});

describe("a permission", () => {
  it.live("is shown with what the agent wants to do, also when the words come later", () =>
    withTurns(
      () => [({ mayI }) => Effect.as(mayI("rm old é.txt"), said)],
      Effect.fnUntraced(function* (folder) {
        const runner = yield* StepRunner;
        const handle = yield* runner.startStep(step(folder));
        const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
        expect(request).toMatchObject({ kind: "permission", detail: "rm old é.txt" });
        yield* runner.stopStep(handle);
      }),
    ),
  );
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

  it.live("says so when an agent is not set up", () =>
    withTurns(
      () => [],
      Effect.fnUntraced(function* (folder) {
        const error = yield* Effect.flip(doStep(step(folder, { agent: "claude" })));
        expect(error).toMatchObject({ message: "Claude is not set up in the settings." });
      }),
    ),
  );
});
