// How hard an agent thinks in a step: from the drawing to the words that each provider really gets.
import { query } from "@anthropic-ai/claude-agent-sdk";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { type StartStep, StepRunner } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import {
  DEFAULT_SERVER_SETTINGS,
  type ModelSelection,
  ProjectId,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import {
  effortsOf,
  modelOfStep,
  usualEffortOf,
  worksWithOf,
} from "@combraton-base/shared/stepModel";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Stream from "effect/Stream";

import { makeClaudeQueryOptions } from "../orchestration-v2/Adapters/ClaudeAdapter.ts";
import { buildCodexTurnStartParams } from "../orchestration-v2/Adapters/CodexAdapter.ts";
import {
  BUNDLED_CLAUDE_MODEL_CATALOG,
  resolveClaudeModelsForVersion,
} from "../provider/ClaudeModelCatalog.ts";
import { asMiniMax } from "./agentsMiniMax.ts";
import { ownMiniMax } from "./agentsMiniMaxTestkit.ts";
import { madeUpAdapter } from "./agentTestkit.ts";
import { layerStepRunnerOn, makeRunFolder, readyProvider, step } from "./stepRunnerTestkit.ts";

const model = (
  slug: string,
  isCustom: boolean,
  efforts?: string,
): ServerProvider["models"][number] => ({
  slug,
  name: slug,
  isCustom,
  capabilities:
    efforts === undefined
      ? null
      : {
          optionDescriptors: [
            {
              id: "reasoningEffort",
              label: "Reasoning",
              type: "select",
              options: efforts.split(" ").map((id) => ({ id, label: id })),
            },
          ],
        },
});
const providers = {
  claude: readyProvider(
    "claudeAgent",
    "claudeAgent",
    resolveClaudeModelsForVersion(BUNDLED_CLAUDE_MODEL_CATALOG, "2.1.354"),
  ),
  // Set up before there were levels: its models say nothing about them.
  minimax: asMiniMax(
    readyProvider("minimax", "claudeAgent", [
      model("MiniMax-M4[1m]", true),
      model("MiniMax-M4-Highspeed", true),
      model("MiniMax-M3.1-Flash[1m]", true),
      model("DeepSeek-Flash", true),
      model("MiniMax-M3", true),
    ]),
    ownMiniMax().environment,
  ),
  codex: readyProvider("codex", "codex", [model("gpt-6-luna", false, "low medium high")]),
  // No session has told yet which levels it has.
  gemini: readyProvider("antigravity", "antigravity", [model("gemini-4-neon", false)]),
};
type Agent = keyof typeof providers;

/** What the program of an agent is opened with for a step, and what the runner says about it. */
const openedWith = (agent: Agent, how: Pick<StartStep, "model" | "effort">) =>
  Effect.map(startedWith(agent, how), ({ opened }) => opened);

const startedWith = (agent: Agent, how: Pick<StartStep, "model" | "effort">) =>
  Effect.gen(function* () {
    const { instanceId, driver } = providers[agent];
    const opened = yield* Deferred.make<ModelSelection>();
    const adapter = {
      ...madeUpAdapter(() => Effect.never),
      instanceId: ProviderInstanceId.make(instanceId),
      driver,
      openSession: ({ modelSelection }: { readonly modelSelection: ModelSelection }) =>
        Effect.andThen(Deferred.succeed(opened, modelSelection), Effect.never),
    };
    return yield* Effect.gen(function* () {
      const folder = yield* makeRunFolder;
      const { worksWith } = yield* (yield* StepRunner).startStep(step(folder, { agent, ...how }));
      return { opened: yield* Deferred.await(opened), worksWith };
    }).pipe(Effect.provide(layerStepRunnerOn([providers[agent]], () => Effect.succeed([adapter]))));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

/** The command line that the program `claude` is started with. */
const commandLine = (modelSelection: ModelSelection) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a command line é " });
    const [program, said] = [`${folder}/claude`, `${folder}/said.txt`];
    yield* fs.writeFileString(program, `#!/bin/sh\nprintf '%s ' "$@" > "${said}"\n`);
    yield* fs.chmod(program, 0o755);
    const options = makeClaudeQueryOptions({
      modelSelection,
      nativeThreadId: "11111111-1111-4111-8111-111111111111",
      resume: false,
      cwd: folder,
      environment: { PATH: "/usr/bin:/bin", HOME: folder },
    });
    const messages = query({
      prompt: "Hello",
      options: { ...options, pathToClaudeCodeExecutable: program },
    });
    // It says nothing and ends, which is an error for who listens.
    yield* Stream.fromAsyncIterable(messages, () => "ended").pipe(Stream.runDrain, Effect.ignore);
    const line = yield* fs.readFileString(said);
    return /--effort=\S+/.exec(line)?.[0] ?? (line.includes("--model") ? "no effort" : line);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe.skipIf(onWindows)("the command line of Claude Code", () => {
  it.live.each<[Agent, Pick<StartStep, "model" | "effort">, string]>([
    ["claude", { model: "claude-opus-5-6", effort: "high" }, "--effort=high"],
    ["claude", { model: "claude-haiku-5-5" }, "--effort=medium"],
    ["minimax", { model: "MiniMax-M4[1m]", effort: "high" }, "--effort=high"],
    ["minimax", { model: "MiniMax-M4[1m]" }, "no effort"],
  ])("for %s with %j", ([agent, how, expected]) =>
    Effect.gen(function* () {
      const selection = yield* openedWith(agent, how);
      expect(selection.model).toBe(how.model);
      expect(yield* commandLine(selection)).toBe(expected);
      // The page names the same, also when nobody chose it.
      const { worksWith } = yield* startedWith(agent, how);
      expect(worksWith?.effort ? `--effort=${worksWith.effort}` : "no effort").toBe(expected);
    }),
  );

  // The person's default can be from a model that had more levels.
  it.live("has the usual level in the place of a saved one that the model does not have", () =>
    Effect.gen(function* () {
      const { claude } = providers;
      const model = "claude-opus-4-5";
      expect(effortsOf(claude.models.find(({ slug }) => slug === model)!)).toHaveLength(3);
      const options = [{ id: "effort", value: "max" }];
      const defaultModelSelection = { instanceId: claude.instanceId, model, options };
      const id = ProjectId.make("project-1");
      const project = { defaultModelSelection };
      const selection = modelOfStep(claude, DEFAULT_SERVER_SETTINGS, id, project, {})!;
      expect(selection.options).toEqual(options);
      expect(yield* commandLine(selection)).toBe("--effort=high");
      expect(worksWithOf(claude, selection)).toEqual({ model, effort: "high" });
    }),
  );
});

describe("the message that starts a turn of Codex", () => {
  it.live.each([
    ["high", '"effort":"high"', '"reasoning_effort":"high"'],
    [undefined, undefined, undefined],
  ])("with the effort %s", ([effort, ofTurn, ofMode]) =>
    Effect.gen(function* () {
      const how = { model: "gpt-6-luna", ...(effort === undefined ? {} : { effort }) };
      const params = yield* buildCodexTurnStartParams({
        nativeThreadId: "a-thread",
        codexInput: [{ type: "text", text: "Build it" }],
        runtimePolicy: { runtimeMode: "full-access", interactionMode: "default", cwd: null },
        modelSelection: yield* openedWith("codex", how),
      });
      const sent = JSON.stringify(params);
      expect(sent).toContain('"model":"gpt-6-luna"');
      expect(/"effort":"\w+"/.exec(sent)?.[0]).toBe(ofTurn);
      expect(/"reasoning_effort":"\w+"/.exec(sent)?.[0]).toBe(ofMode);
    }),
  );
});

describe("what a started step says that it works with", () => {
  it.live.each<[Agent, Pick<StartStep, "model" | "effort">, object]>([
    ["claude", { effort: "high" }, { model: "claude-opus-5-6", effort: "high" }],
    ["claude", {}, { model: "claude-opus-5-6", effort: "medium" }],
    // Codex is told no level then, so nobody can say which one it takes.
    ["codex", { model: "gpt-6-luna" }, { model: "gpt-6-luna" }],
    ["codex", { model: "gpt-6-luna", effort: "max" }, { model: "gpt-6-luna" }],
    ["codex", { model: "gpt-6-luna", effort: "low" }, { model: "gpt-6-luna", effort: "low" }],
    ["gemini", { model: "gemini-4-neon", effort: "high" }, { model: "gemini-4-neon" }],
    // Its program chooses the model itself, so nobody can name it.
    ["gemini", { effort: "high" }, {}],
  ])("is what was sent: %s with %j", ([agent, how, expected]) =>
    Effect.gen(function* () {
      expect((yield* startedWith(agent, how)).worksWith).toEqual(expected);
    }),
  );
});

describe("the levels of MiniMax", () => {
  it("are there also when it was set up long ago, and only where somebody says them", () => {
    const five = ["low", "medium", "high", "xhigh", "max"];
    const levels = providers.minimax.models.map((one) => [
      one.slug,
      effortsOf(one)?.map(({ effort }) => effort),
    ]);
    expect(levels).toEqual([
      ["MiniMax-M4[1m]", five],
      ["MiniMax-M4-Highspeed", five],
      ["MiniMax-M3.1-Flash[1m]", five],
      ["DeepSeek-Flash", ["low", "high", "max"]],
      ["MiniMax-M3", undefined],
    ]);
  });

  it("have no usual one that the app could name, because it sends none then", () => {
    const usual = providers.minimax.models.map(({ slug }) =>
      usualEffortOf(providers.minimax, slug),
    );
    expect(new Set(usual)).toEqual(new Set([null]));
  });
});
