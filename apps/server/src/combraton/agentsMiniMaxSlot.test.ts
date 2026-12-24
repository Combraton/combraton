// oxlint-disable effecttsgo/node-builtin-import -- the outside of a real program: its folder, its process number.
// The slot suite on the real `claude` program, set up as our MiniMax, with a fake MiniMax behind it.
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { ServerProvider } from "@combraton-base/contracts";
import * as ProviderContinuationRequests from "@combraton-base/provider-core/server/ProviderContinuationRequests";
import * as AdapterHarness from "@combraton-base/provider-testing/adapterHarness";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { slotBriefs } from "../../../../combraton/runner/test/slot-suite.ts";
import * as ServerConfig from "../config.ts";
import { createClaudeAdapter } from "../orchestration-v2/Adapters/ClaudeAdapter.ts";
import * as ProviderInstallationGate from "../provider/ProviderInstallationGate.ts";
import {
  type FakeMode,
  type FakeReply,
  type FakeRequest,
  startFakeMiniMax,
} from "./agentsFakeMiniMax.ts";
import { asMiniMax } from "./agentsMiniMax.ts";
import { claude, key, layerRealClaude, openProject, ownMiniMax } from "./agentsMiniMaxTestkit.ts";
import { describeAgentSlot, goOnInCopy, watchChats } from "./agentsTestkit.ts";
import {
  doStep,
  layerStepRunnerOn,
  makeRunFolder,
  readyProvider,
  step,
} from "./stepRunnerTestkit.ts";

const answers = {
  [slotBriefs.writes]: { result: "Wrote the file" },
  [slotBriefs.approves]: { result: "Looks good", verdict: "approved", mustChange: "" },
  [slotBriefs.sendsBack]: {
    result: "Found a problem",
    verdict: "sendBack",
    mustChange: "The file needs a title",
  },
};
const bash = (command: string): FakeReply => ({ tool: "Bash", input: { command } });

const stopLatest = (starts: string) => {
  const [, pid] = [...NodeFS.readFileSync(starts, "utf8").matchAll(/^pid (\d+)$/gm)].at(-1) ?? [];
  process.kill(Number(pid), "SIGKILL");
  return null;
};

/** A model that does what the last brief in the chat asks for. */
const model =
  (starts: string, handBack: (value: object) => Promise<void>) =>
  async (body: string): Promise<FakeReply> => {
    const [brief, at] = Object.values(slotBriefs)
      .map((one) => [one, body.lastIndexOf(one)] as const)
      .reduce((last, next) => (next[1] > last[1] ? next : last));
    const since = at < 0 ? "" : body.slice(at);
    const worked = since.includes('"tool_result"');
    if (at < 0 || brief === slotBriefs.saysNothing) return { text: "" };
    if (brief === slotBriefs.waits) return null;
    if (brief === slotBriefs.crashes) return stopLatest(starts);
    if (brief === slotBriefs.writes && !worked) return bash("echo started >> started.txt");
    if (brief === slotBriefs.asks) {
      if (!worked) return bash("touch permitted.txt");
      const refused = since.includes('"is_error":true');
      await handBack({ notes: [], result: refused ? "Was refused" : "Made it" });
    } else await handBack({ notes: [], ...answers[brief] });
    return { text: "That is all." };
  };

const modelOf = (slug: string, isCustom: boolean): ServerProvider["models"][number] => ({
  slug,
  name: slug,
  isCustom,
  capabilities: null,
});
const models = [modelOf("claude-opus-5-6", false), modelOf("MiniMax-M4[1m]", true)];
const miniMaxProvider = asMiniMax(
  readyProvider("minimax", "claudeAgent", models),
  ownMiniMax().environment,
);
/** The person's own Claude: the same program, and in these tests with the same fake behind it. */
const claudeProvider = readyProvider("claudeAgent", "claudeAgent", miniMaxProvider.models);

/** Our MiniMax as the driver of Claude Code starts it, with this trouble. */
const layerMiniMax = (requests: FakeRequest[], trouble?: FakeMode | "noNetwork") =>
  Layer.unwrap(
    Effect.gen(function* () {
      const miniMax = yield* startFakeMiniMax;
      if (trouble !== undefined && trouble !== "noNetwork") miniMax.mode = trouble;
      const address = trouble === "noNetwork" ? "http://127.0.0.1:9/anthropic" : miniMax.address;
      const opened = yield* openProject({ miniMax, files: {}, address });
      const { config, inChats, starts, variables } = opened;
      // The auto mode asks the person only when a rule of the person says so.
      const rules = { permissions: { ask: ["Bash(touch permitted.txt)"] } };
      const own = variables.CLAUDE_CONFIG_DIR ?? "";
      NodeFS.mkdirSync(own);
      NodeFS.writeFileSync(NodePath.join(own, "settings.json"), JSON.stringify(rules));
      yield* Effect.addFinalizer(() => Effect.sync(() => requests.push(...miniMax.requests)));
      const adapterOf = ({ instanceId }: ServerProvider) =>
        createClaudeAdapter(
          {
            instanceId,
            displayName: undefined,
            accentColor: undefined,
            environment: [],
            enabled: true,
            config,
          },
          {},
        ).pipe(inChats);
      const providers = [miniMaxProvider, claudeProvider];
      return layerStepRunnerOn(providers, (handBack) =>
        Effect.gen(function* () {
          const { watch, chatId } = watchChats();
          const adapters = yield* Effect.forEach(providers, adapterOf);
          // oxlint-disable-next-line combraton/no-manual-effect-runtime-in-tests -- the fake server answers outside of Effect.
          const run = Effect.runPromiseWith(yield* Effect.context());
          miniMax.reply = model(starts, (value) => run(handBack(chatId(), value)));
          return adapters.map(watch);
        }).pipe(
          Effect.provideService(HostProcess.Environment, variables),
          Effect.provideService(HostProcess.HomeDirectory, variables.HOME ?? ""),
          Effect.orDie,
        ),
      );
    }),
  ).pipe(
    Layer.provide([
      ProviderInstallationGate.layer,
      ProviderContinuationRequests.layer,
      ServerConfig.layerTest(process.cwd(), { prefix: "minimax slot é " }),
    ]),
    Layer.provide(layerRealClaude),
    Layer.provide(AdapterHarness.testLayer()),
  );

describe.skipIf(claude === undefined)("on the real claude program", () => {
  const requests: FakeRequest[] = [];

  describeAgentSlot("MiniMax", "minimax", layerMiniMax(requests));

  it("asked only MiniMax, with its key and its model", () => {
    const asked = requests.filter(({ path }) => path.includes("/v1/messages"));
    expect(asked.length).toBeGreaterThan(0);
    expect(new Set(asked.map((request) => request.key))).toEqual(new Set([key]));
    expect(new Set(asked.map((request) => request.model))).toEqual(new Set(["MiniMax-M4"]));
  });

  it.live.each([
    ["wrongKey", "signedOut", "API key missing or invalid."],
    ["noQuota", "limitReached", "usage limit exceeded, weekly usage limit reached (2056)"],
    ["noNetwork", "agentFailed", "MiniMax cannot be reached. Check your internet connection"],
    ["tooLong", "agentFailed", "The chat with MiniMax has become too long. Redo the step"],
    ["tellsKey", "signedOut", 'MiniMax says: "invalid api key: [REDACTED]"'],
  ] as const)("ends a step with the reason: %s", ([trouble, why, words]) =>
    Effect.gen(function* () {
      const folder = yield* makeRunFolder;
      const { end } = yield* doStep(step(folder, { agent: "minimax", brief: slotBriefs.writes }));
      expect(end).toMatchObject({ outcome: "failed", why });
      expect(end.reason).toContain(words);
      expect(end.reason).not.toContain(key);
    }).pipe(Effect.provide(layerMiniMax([], trouble).pipe(Layer.provideMerge(NodeServices.layer)))),
  );

  it.live("knows in a copied chat what was said and done in the first one", () => {
    const asked: FakeRequest[] = [];
    return goOnInCopy("minimax").pipe(
      Effect.provide(layerMiniMax(asked).pipe(Layer.provideMerge(NodeServices.layer))),
      Effect.map(({ end, how, cameAsText }) => {
        expect(how).toBe("native_fork");
        expect(cameAsText).toBe(false);
        expect(end).toMatchObject({ outcome: "done", verdict: "approved" });
        const inCopy = asked.find(({ body }) => body.includes(slotBriefs.approves))?.body;
        // The command of the first step is still a call there, not a story about it.
        expect(inCopy).toMatch(/"type":"tool_use","id":"toolu_\d+","name":"Bash"/);
        expect(inCopy).toContain("echo started >> started.txt");
      }),
    );
  });

  it.live("gets a chat of Claude as a text", () => {
    const asked: FakeRequest[] = [];
    return goOnInCopy("minimax", "claude").pipe(
      Effect.provide(layerMiniMax(asked).pipe(Layer.provideMerge(NodeServices.layer))),
      Effect.map(({ end, how, cameAsText }) => {
        expect(how).toBe("portable_context");
        expect(cameAsText).toBe(true);
        expect(end).toMatchObject({ outcome: "done", verdict: "approved" });
        const inCopy = asked.find(({ body }) => body.includes(slotBriefs.approves))?.body;
        expect(inCopy).toContain(slotBriefs.writes);
        expect(inCopy).not.toContain('"type":"tool_use"');
      }),
    );
  });
});
