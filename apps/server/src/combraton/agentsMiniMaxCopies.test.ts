// The first `claude` on a computer can be a program of the terminal around the real one. The one of
// cmux keeps a copy of the settings it was started with, and nobody ever removes it.
// oxlint-disable effecttsgo/node-builtin-import -- it looks at the files that a program left behind.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { instanceOfAgent, ProviderDriverKind } from "@combraton-base/contracts";
import { onWindows } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as ServerConfig from "../config.ts";
import { BUNDLED_CLAUDE_MODEL_CATALOG } from "../provider/ClaudeModelCatalog.ts";
import {
  makePendingClaudeProvider,
  probeClaudeWorkspaceSnapshot,
} from "../provider/ClaudeProvider.ts";
import { makeClaudeTextGeneration } from "../textGeneration/ClaudeTextGeneration.ts";
import { startFakeMiniMax } from "./agentsFakeMiniMax.ts";
import { chatIn, layerRealClaude, openProject, type Project } from "./agentsMiniMaxTestkit.ts";

/**
 * Copies the settings into `kept` as the program of cmux does, whose own switch turns that off. It
 * also notes that it was started with settings, and ends without an answer.
 */
const standInFor = (kept: string) => `
while [ $# -gt 0 ]; do
  if [ "$1" = "--settings" ]; then
    echo started >> "${kept}/starts"
    [ "$CMUX_CLAUDE_HOOKS_DISABLED" = "1" ] || cp "$2" "${kept}/copy-$$.json"
  fi
  shift
done
exit 1`;

const makeFolder = Effect.acquireRelease(
  Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "terminal é "))),
  (folder) => Effect.sync(() => NodeFS.rmSync(folder, { recursive: true, force: true })),
);

const layerAll = layerRealClaude.pipe(
  Layer.provideMerge(
    ServerConfig.layerTest(process.cwd(), { prefix: "minimax copies é " }).pipe(
      Layer.provide(NodeServices.layer),
    ),
  ),
);

/** The ways in which the app starts a Claude Code. All fail here, as the stand-in answers nothing. */
const ways = {
  "a chat or a step": (project: Project) => chatIn(project).pipe(Effect.ignore),
  "a title": Effect.fnUntraced(
    function* (project: Project) {
      const { config, folder, variables } = yield* openProject(project);
      const { generateThreadTitle } = yield* makeClaudeTextGeneration(config, variables);
      const modelSelection = { instanceId: instanceOfAgent.minimax, model: "MiniMax-M4[1m]" };
      yield* generateThreadTitle({ cwd: folder, message: "Hello", modelSelection });
    },
    (ending) => Effect.ignore(ending),
  ),
  "a look at a project": Effect.fnUntraced(
    function* (project: Project) {
      const { config, folder, variables } = yield* openProject(project);
      const before = {
        ...(yield* makePendingClaudeProvider(config, BUNDLED_CLAUDE_MODEL_CATALOG)),
        instanceId: instanceOfAgent.minimax,
        driver: ProviderDriverKind.make("claudeAgent"),
      };
      yield* probeClaudeWorkspaceSnapshot(config, before, folder, variables);
    },
    (ending) => Effect.ignore(ending),
  ),
};

// The program in place of `claude` is a script, and Windows starts none under that name.
describe.skipIf(onWindows)("the key of MiniMax", () => {
  it.live.each(Object.entries(ways))(
    "the terminal keeps no copy of the key after %s",
    ([, start]) =>
      Effect.gen(function* () {
        const kept = yield* makeFolder;
        const miniMax = yield* startFakeMiniMax;
        const project = { miniMax, files: {}, standIn: standInFor(kept) };
        yield* start(project);
        expect(NodeFS.readdirSync(kept)).toEqual(["starts"]);
      }).pipe(Effect.scoped, Effect.provide(layerAll)),
  );
});
