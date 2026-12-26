// Drawings on the app's real engine, with made up agents. Closing the engine is a restart of the app.
// oxlint-disable effecttsgo/node-builtin-import -- the test reads the source as text
import * as NodeFS from "node:fs";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  CommandEnvironment,
  DrawingRuns,
  layerDrawingRuns,
  layerNoMemory,
  layerRunWork,
  type NumberedRunEvent,
  RunEngine,
  type RunEvent,
  RunInput,
  RunWork,
  type StartStep,
} from "@combraton/runner";
import {
  layerFakeRunFolders,
  layerFakeStepRunner,
  layerRunLogInMemory,
  makeShared,
} from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Digest from "effect/crypto/Digest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { layerFromPath } from "../persistence/Sqlite.ts";
import { DRAWING_VERSION, layerDrawingEngine } from "./drawingWorkflow.ts";

const readInput = Schema.decodeUnknownEffect(Schema.fromJsonString(RunInput));

/** A run as version 1 saved it. It must always be readable, so never change this text. */
const savedByVersion1 = `{"runId":"run-1","projectId":"project-1","projectFolder":"/a project é","folder":"/runs/run-1","goal":"Tidy the list","workflow":{"format":"combraton.workflow/1","name":"Build and ask","summary":"Builds and asks","useWhen":"","blanks":[],"steps":[{"id":"build","name":"Build","after":[],"kind":"agent","agent":"claude","model":"claude-haiku-5-5","brief":"Build it","gives":"The list","files":"changes"},{"id":"ask","name":"Ask","after":["build"],"kind":"question","question":"Good?","answers":[{"say":"Yes","then":"continue"},{"say":"No","then":"end"}]}],"loops":[]},"reused":[],"note":{"stepIds":["build"],"text":"Mind the owl"},"continueChats":[]}`;

const makeApp = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const parent = yield* fs.makeTempDirectoryScoped({ prefix: "an engine é " });
  const folder = path.join(parent, "a run");
  yield* fs.makeDirectory(folder);
  const saved = new Map<string, readonly NumberedRunEvent[]>();
  const started: StartStep[] = [];
  const release = Deferred.makeUnsafe<void>();
  // The chats outlive the engine here, as they do in the app.
  const chats = yield* Layer.build(
    layerFakeStepRunner((step) => {
      started.push(step);
      return Effect.as(Deferred.await(release), { result: "Built it" });
    }),
  );
  const layer = layerDrawingRuns.pipe(
    Layer.provide(layerDrawingEngine),
    Layer.provide(layerRunWork),
    Layer.provide([
      Layer.succeedContext(chats),
      layerRunLogInMemory(saved),
      layerFakeRunFolders,
      layerNoMemory,
      Layer.succeed(CommandEnvironment, { current: Effect.succeed({}) }),
      layerFromPath(path.join(parent, "runs.sqlite")),
    ]),
    Layer.provide(NodeCrypto.layer),
    Layer.fresh,
  );
  const input = { ...(yield* readInput(savedByVersion1)), folder };
  const events = () => (saved.get(input.runId) ?? []).map(({ event }) => event);
  const until = Effect.fnUntraced(function* (type: RunEvent["type"]) {
    const runs = yield* DrawingRuns;
    yield* runs.events(input.runId).pipe(
      Stream.takeUntil(({ event }) => event.type === type),
      Stream.runDrain,
    );
  });
  const engineWith = (work: Layer.Layer<RunWork>) =>
    layerDrawingEngine.pipe(
      Layer.provide([work, layerFromPath(":memory:")]),
      Layer.provide(NodeCrypto.layer),
      Layer.fresh,
    );
  return { input, layer, engineWith, events, until, started, release };
});

describe("a drawing in the engine", () => {
  it.live("goes on after a restart with the agent that works and with an open question", () =>
    Effect.gen(function* () {
      const app = yield* makeApp;
      let atWork = 0;
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(app.input);
        yield* app.until("stepStarted");
        atWork = yield* Clock.currentTimeMillis;
      }).pipe(Effect.provide(app.layer));
      // The engine alone would wait 15 seconds for the agent, and the app could not close before.
      expect((yield* Clock.currentTimeMillis) - atWork).toBeLessThan(8000);

      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(app.input);
        yield* Deferred.succeed(app.release, undefined);
        yield* app.until("asked");
      }).pipe(Effect.provide(app.layer));
      expect(app.started).toHaveLength(1);
      expect(app.events().filter(({ type }) => type === "stepEnded")).toHaveLength(1);

      yield* Effect.gen(function* () {
        const runs = yield* DrawingRuns;
        yield* runs.start(app.input);
        const asked = app.events().find((event) => event.type === "asked");
        const requestId = asked?.type === "asked" ? asked.requestId : "";
        const answer = { kind: "choose", index: 0 } as const;
        yield* runs.answer({ runId: app.input.runId, requestId, answer });
        yield* app.until("finished");
      }).pipe(Effect.provide(app.layer));
      expect(app.events().map(({ type }) => type)).toEqual([
        "stepStarting",
        "stepStarted",
        "stepEnded",
        "stepStarted",
        "asked",
        "answered",
        "finished",
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live.each([
    ["asks before a deploy that it cut off", "sh deploy.sh", ["checkEnded", "paused"]],
    [
      "starts tests again that it cut off",
      "sh tests.sh",
      ["stepStarted", "checkEnded", "finished"],
    ],
  ] as const)("after a restart %s", ([, command, then]) =>
    Effect.gen(function* () {
      const app = yield* makeApp;
      const fs = yield* FileSystem.FileSystem;
      const ran = `${app.input.folder}/ran.txt`;
      // The first time it never comes to its end. The second time it finds the file and ends.
      const script = "test -f ran.txt && exit 0; echo x > ran.txt; sleep 60";
      yield* fs.writeFileString(`${app.input.folder}/${command.slice(3)}`, script);
      const step = { id: "run", name: "Run", after: [], kind: "check", command } as const;
      const input = {
        ...app.input,
        note: null,
        workflow: { ...app.input.workflow, steps: [step] },
      };
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(input);
        yield* fs.exists(ran).pipe(Effect.repeat({ until: (isThere) => isThere }));
      }).pipe(Effect.provide(app.layer));
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(input);
        yield* app.until(then[then.length - 1]!);
      }).pipe(Effect.provide(app.layer));
      expect(app.events().map(({ type }) => type)).toEqual(["stepStarted", ...then]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("tries a run again at the next start that the engine gave up", () =>
    Effect.gen(function* () {
      let fails = true;
      const over = Deferred.makeUnsafe<void>();
      const broken = Deferred.makeUnsafe<void>();
      const layerWork = Layer.succeed(
        RunWork,
        RunWork.of({
          move: () =>
            fails
              ? Effect.andThen(Deferred.succeed(broken, undefined), Effect.die("no more tries"))
              : Effect.as(Deferred.succeed(over, undefined), "over" as const),
          stop: () => Effect.void,
          shared: yield* makeShared,
        }),
      );
      const app = yield* makeApp;
      yield* Effect.gen(function* () {
        const engine = yield* RunEngine;
        yield* engine.start(app.input);
        yield* Deferred.await(broken);
        fails = false;
        yield* engine
          .start(app.input)
          .pipe(
            Effect.andThen(Deferred.await(over).pipe(Effect.timeoutOption("1 second"))),
            Effect.repeat({ until: Option.isSome, times: 10 }),
          );
        expect(yield* Deferred.isDone(over)).toBe(true);
      }).pipe(Effect.provide(app.engineWith(layerWork)));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("starts a run once, and gives our code plain numbers", () =>
    Effect.gen(function* () {
      const seen: boolean[] = [];
      const over = Deferred.makeUnsafe<void>();
      const layerCounts = Layer.succeed(
        RunWork,
        RunWork.of({
          move: Effect.fnUntraced(function* () {
            // The engine reads its own rows with large integers, and that must not reach us.
            seen.push(yield* SqlClient.SafeIntegers);
            yield* Deferred.succeed(over, undefined);
            return "over" as const;
          }),
          stop: () => Effect.void,
          shared: yield* makeShared,
        }),
      );
      const app = yield* makeApp;
      yield* Effect.gen(function* () {
        const engine = yield* RunEngine;
        yield* engine.start(app.input);
        yield* Deferred.await(over);
        yield* engine.start(app.input);
      }).pipe(Effect.provide(app.engineWith(layerCounts)));
      expect(seen).toEqual([false]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});

/** What runs inside the engine, without comments and spaces. */
const engineCode = () => {
  const read = (file: string) => NodeFS.readFileSync(new URL(file, import.meta.url), "utf8");
  const loop = read("../../../../combraton/runner/src/run-drawing.ts");
  const workflow = read("./drawingWorkflow.ts");
  const start = workflow.indexOf("const drawingWorkflows");
  const end = workflow.indexOf("const noAgents");
  return (loop + workflow.slice(start, end)).replace(/\/\*[\s\S]*?\*\/|\/\/.*|\s+/g, "");
};

describe("the version of the code inside the engine", () => {
  // An open run replays the code it was started with. When this fails, read "When the version test
  // fails" in combraton/runner/README.md first. Never just put the new number here.
  const known: Record<number, string> = { 1: "b6fb0fcf82492d65" };

  it.effect("goes up when that code changes", () =>
    Effect.gen(function* () {
      const digest = yield* Digest.Digest;
      const code = new TextEncoder().encode(engineCode());
      const hash = Hex.encode(yield* digest.digest(Digest.sha256, code));
      expect(hash.slice(0, 16)).toBe(known[DRAWING_VERSION]);
    }).pipe(Effect.provide(NodeCrypto.layer)),
  );

  it.effect("reads the runs that an older version saved", () =>
    Effect.gen(function* () {
      const input = yield* readInput(savedByVersion1);
      expect(input.workflow.steps.map(({ kind }) => kind)).toEqual(["agent", "question"]);
      expect(input.note?.text).toBe("Mind the owl");
    }),
  );
});
