import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { StepRunner } from "../src/index.ts";
import { type FakeAgent, layerFakeStepRunner } from "../src/testing/index.ts";
import { describeSlot, slotBriefs } from "./slot-suite.ts";

const writes: FakeAgent = Effect.fnUntraced(function* ({ folder }) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.writeFileString(path.join(folder, "started.txt"), "started\n", { flag: "a" });
  return { result: "Wrote the file" };
});

const obedient: FakeAgent = (step) => {
  switch (step.brief) {
    case slotBriefs.writes:
      return writes(step);
    case slotBriefs.waits:
      return Effect.never;
    case slotBriefs.approves:
      return Effect.succeed({ result: "Looks good", verdict: "approved" });
    case slotBriefs.sendsBack:
      return Effect.succeed({
        result: "Found a problem",
        verdict: "sendBack",
        mustChange: "The file needs a title",
      });
    default:
      return Effect.succeed({});
  }
};

describeSlot({
  name: "the fake runner",
  layer: layerFakeStepRunner(obedient),
  // The fake does not look at git, so a folder with a file is enough.
  makeRepository: Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
    yield* fs.writeFileString(path.join(folder, "README.md"), "# A project\n");
    return folder;
  }),
});

it.live("gives the cost that the made up agent reports, and null when it reports none", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped();
    const costOf = (key: string, cost?: number) =>
      Effect.gen(function* () {
        const runner = yield* StepRunner;
        const step = yield* runner.startStep({
          key,
          kind: "agent",
          folder,
          title: "Look",
          agent: "claude",
          brief: "Look around.",
          files: "reads",
        });
        return (yield* runner.waitForStep(step)).cost;
      }).pipe(
        Effect.provide(
          layerFakeStepRunner(() =>
            Effect.succeed({ result: "Looked", ...(cost === undefined ? {} : { cost }) }),
          ),
        ),
      );
    expect(yield* costOf("run/look/1", 0.42)).toBe(0.42);
    expect(yield* costOf("run/look/2")).toBeNull();
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
