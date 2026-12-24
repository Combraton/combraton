// oxlint-disable effecttsgo/node-builtin-import -- a made up program that writes files like the real one.
// The slot suite on the app's real Antigravity adapter, with a made up Antigravity program behind it.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProviderInstanceId, type ThreadId } from "@combraton-base/contracts";
import {
  acpTransportError,
  type FakeAcpRuntimeOptions,
  makeFakeAcpRuntime,
} from "@combraton-base/provider-acp/testing";
import * as AdapterHarness from "@combraton-base/provider-testing/adapterHarness";
import { resolveSelfInvocation } from "@combraton-base/shared/nodeRuntime";
import { describe, expect, it } from "@effect/vitest";
import { AcpRequestError } from "effect-acp/errors";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import antigravityInitialize from "../../../../packages/effect-acp/test/fixtures/antigravity-initialize.json" with { type: "json" };
import { slotBriefs } from "../../../../combraton/runner/test/slot-suite.ts";
import { makeAntigravityAdapter } from "../orchestration-v2/Adapters/AntigravityAdapter.ts";
import { describeAgentSlot, goOnInCopy, watchChats } from "./agentsTestkit.ts";
import { read, write } from "./folderTestkit.ts";
import {
  doStep,
  type HandBack,
  layerStepRunnerOn,
  makeRunFolder,
  readyProvider,
  step,
} from "./stepRunnerTestkit.ts";

const model = { modelId: "gemini-test", name: "Gemini Test" };
const modes = {
  currentModeId: "default",
  availableModes: [
    { id: "default", name: "Default" },
    { id: "auto", name: "Auto" },
  ],
};
const done = { stopReason: "end_turn" as const };
const nothing = { notes: [] };
/** What the made up program was told, for the tests. */
interface Seen {
  readonly modes: string[];
  readonly texts: string[];
  /** The folders that it found when it was told something. */
  readonly skillFolders: Set<string>;
}

/** Antigravity makes these two in every folder it works in. */
const makeSkillFolders = (folder: string, seen: Seen) => {
  for (const name of [".gemini/skills", ".agents/skills"]) {
    if (NodeFS.existsSync(NodePath.join(folder, name))) seen.skillFolders.add(name);
    NodeFS.mkdirSync(NodePath.join(folder, name), { recursive: true });
  }
};

const program = (
  folder: string,
  seen: Seen,
  chatId: () => ThreadId,
  handBack: HandBack,
  signedOut: boolean,
): FakeAcpRuntimeOptions => ({
  // What the real program said about itself.
  initializeResult: antigravityInitialize,
  modes,
  models: { currentModelId: model.modelId, availableModels: [model] },
  configOptions: [
    {
      id: "model",
      name: "Model",
      category: "model",
      type: "select",
      currentValue: model.modelId,
      options: [{ value: model.modelId, name: model.name }],
    },
  ],
  onSetMode: (mode) => Effect.sync(() => (seen.modes.push(mode), {})),
  onPrompt: Effect.fnUntraced(function* (payload, _options, controller) {
    makeSkillFolders(folder, seen);
    const text = payload.prompt.flatMap((part) => (part.type === "text" ? [part.text] : [])).join();
    seen.texts.push(text);
    if (signedOut) return yield* AcpRequestError.authRequired();
    // The latest one counts: a copied chat is told the earlier ones too.
    const brief = Object.values(slotBriefs)
      .filter((one) => text.includes(one))
      .toSorted((a, b) => text.lastIndexOf(b) - text.lastIndexOf(a))[0];
    const answer = Effect.fnUntraced(function* (value: object) {
      yield* handBack(chatId(), { ...nothing, ...value });
      yield* controller.emitText("That is all.");
      return done;
    });
    switch (brief) {
      case slotBriefs.writes:
        write(folder, "started.txt", `${read(folder, "started.txt") ?? ""}started\n`);
        return yield* answer({ result: "Wrote the file" });
      case slotBriefs.waits:
        return yield* Effect.never;
      case slotBriefs.crashes: {
        const error = acpTransportError("Antigravity ended");
        yield* controller.terminate(error);
        return yield* error;
      }
      case slotBriefs.asks: {
        const { outcome } = yield* controller.requestPermission({
          sessionId: controller.sessionId,
          toolCall: {
            toolCallId: "call_1",
            title: "touch permitted.txt",
            kind: "execute",
            status: "pending",
            rawInput: { CommandLine: "touch permitted.txt" },
          },
          options: [
            { optionId: "allow", name: "Allow", kind: "allow_once" },
            { optionId: "reject", name: "Reject", kind: "reject_once" },
          ],
        });
        const allowed = outcome.outcome === "selected" && outcome.optionId === "allow";
        if (allowed) write(folder, "permitted.txt", "yes\n");
        return yield* answer({ result: allowed ? "Made it" : "Was refused" });
      }
      case slotBriefs.approves:
        return yield* answer({ result: "Looks good", verdict: "approved", mustChange: "" });
      case slotBriefs.sendsBack:
        return yield* answer({
          result: "Found a problem",
          verdict: "sendBack",
          mustChange: "The file needs a title",
        });
      default:
        return done;
    }
  }),
});

const layerGemini = (seen: Seen, signedOut = false) =>
  layerStepRunnerOn(
    [
      readyProvider("antigravity", "antigravity", [
        { slug: model.modelId, name: model.name, isCustom: false, capabilities: null },
      ]),
    ],
    Effect.fnUntraced(function* (handBack) {
      const { watch, chatId } = watchChats();
      const adapter = watch(
        yield* makeAntigravityAdapter({
          instanceId: ProviderInstanceId.make("antigravity"),
          selfInvocation: yield* resolveSelfInvocation(),
          withProcess: (_stop, task) => task,
          defaultModel: Effect.undefined,
          makeRuntime: (input) =>
            Effect.gen(function* () {
              const fake = yield* makeFakeAcpRuntime(
                program(input.cwd, seen, chatId, handBack, signedOut),
              );
              yield* Effect.addFinalizer(() => fake.controller.close());
              return fake.attach(input);
            }),
        }),
      );
      return [adapter];
    }, Effect.orDie),
  ).pipe(Layer.provide(AdapterHarness.testLayer()));

const nobody = (): Seen => ({ modes: [], texts: [], skillFolders: new Set() });
const seen = nobody();

describeAgentSlot("Gemini", "gemini", layerGemini(seen));

describe("Gemini in the folder of a step", () => {
  it("works there in Antigravity's own Auto mode, and its two empty folders are no changes", () => {
    expect(new Set(seen.modes)).toEqual(new Set(["auto"]));
    // They were still there for a later step, and no test above counted them as changes.
    expect(seen.skillFolders).toEqual(new Set([".gemini/skills", ".agents/skills"]));
  });
});

describe("Gemini in trouble and in a copy", () => {
  it.live("says that it is signed out when Google asks for a login in the middle", () =>
    Effect.gen(function* () {
      const { end } = yield* doStep(step(yield* makeRunFolder, { agent: "gemini" }));
      const reason = "Gemini is signed out. Sign in, then continue.";
      expect(end).toMatchObject({ outcome: "failed", why: "signedOut", reason });
    }).pipe(
      Effect.provide(layerGemini(nobody(), true).pipe(Layer.provideMerge(NodeServices.layer))),
    ),
  );

  it.live("gets the earlier chat as a text, as Antigravity cannot copy one", () => {
    const told = nobody();
    return goOnInCopy("gemini").pipe(
      Effect.provide(layerGemini(told).pipe(Layer.provideMerge(NodeServices.layer))),
      Effect.map(({ end, how, cameAsText }) => {
        expect(how).toBe("portable_context");
        expect(cameAsText).toBe(true);
        expect(end).toMatchObject({ outcome: "done", verdict: "approved" });
        // What was asked and what was answered in the first chat, both as text.
        expect(told.texts.at(-1)).toContain(slotBriefs.writes);
        expect(told.texts.at(-1)).toContain("That is all.");
      }),
    );
  });
});
