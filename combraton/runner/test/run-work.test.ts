// Single moves of a run that ended meanwhile.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import {
  layerNoMemory,
  layerRunWork,
  type NumberedRunEvent,
  RunFolders,
  RunLog,
  RunWork,
  type StepHandle,
  StepRunner,
} from "../src/index.ts";
import {
  layerFakeRunFolders,
  layerFakeStepRunner,
  layerRunLogInMemory,
} from "../src/testing/index.ts";
import { readFolder } from "../src/testing/folder-files.ts";
import { agent, check, did, numbered, runOf } from "./drawings.ts";

it.live("does not run a check when the run ended while its files were saved", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a run é " });
    const saved = new Map<string, readonly NumberedRunEvent[]>();
    const layerEndsWhileSaving = Layer.effect(
      RunFolders,
      Effect.gen(function* () {
        const folders = yield* RunFolders;
        const log = yield* RunLog;
        return RunFolders.of({
          ...folders,
          save: (one) =>
            Effect.andThen(log.append("run-1", [{ type: "ended" }]), folders.save(one)),
        });
      }),
    ).pipe(Layer.provide(layerFakeRunFolders));
    const layer = layerRunWork.pipe(
      Layer.provide([layerEndsWhileSaving, layerFakeStepRunner(() => Effect.never), layerNoMemory]),
      Layer.provide(layerRunLogInMemory(saved)),
    );
    const input = runOf([check("test", [], "touch ran.txt")], [], { folder });
    const work = yield* RunWork.pipe(Effect.provide(layer));
    yield* work.move(input);
    expect([...(yield* readFolder(folder)).keys()]).toEqual([]);
    expect(saved.get("run-1")?.map(({ event }) => event.type)).toEqual(["ended"]);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("stops an agent that a restart of the app left at work in a run that is over", () =>
  Effect.gen(function* () {
    const events = numbered([...did("build").slice(0, 1), { type: "ended" }]);
    const stopped: StepHandle[] = [];
    const layerRunner = Layer.effect(
      StepRunner,
      Effect.map(StepRunner, (runner) =>
        StepRunner.of({
          ...runner,
          stopStep: (step) => Effect.sync(() => void stopped.push(step)),
        }),
      ),
    ).pipe(Layer.provide(layerFakeStepRunner(() => Effect.never)));
    const layer = layerRunWork.pipe(
      Layer.provide([
        layerRunner,
        layerFakeRunFolders,
        layerNoMemory,
        layerRunLogInMemory(new Map([["run-1", events]])),
      ]),
    );
    const work = yield* RunWork.pipe(Effect.provide(layer));
    expect(yield* work.move(runOf([agent("build")]))).toBe("over");
    expect(stopped).toEqual([{ key: "run-1/build/1", chatId: "chat of build" }]);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
