// What came out of a run: the last answer, the files outside, and what of it nobody else may read.
import type { WorkView } from "@combraton/drawing/views";
import type { NumberedRunEvent, RunEvent, StepEnd } from "@combraton/runner";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type { PlatformError } from "effect/PlatformError";

import { receiptOf } from "../src/receipt.ts";
import { runView } from "../src/view.ts";
import { checked, ended, numbered, runRecord, sentBack, started } from "./examples.ts";
import { finish } from "./second-path.ts";
import { makeTestPlace, watchUntil } from "./testkit.ts";

const table = "| Day | Plan |\n| --- | --- |\n| Monday | Write |\n\n[More](https://example.org)";
const work = (build: Partial<StepEnd> = {}, review: Partial<StepEnd> = {}): readonly RunEvent[] => [
  started("build"),
  ended("build", { changedFiles: ["login.ts"], result: "Made a plan", said: table, ...build }),
  started("review"),
  ended("review", { verdict: "approved", result: "All good", said: "I read all of it", ...review }),
  started("tests"),
  checked(0, "Tests  38 passed (38)"),
];

/** An own home folder with a file in it, for one test. */
const makeHome = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "a home é " });
  yield* fs.writeFileString(path.join(home, "plan.md"), "Monday: write");
  return { fs, home, at: (name: string) => path.join(home, name) };
}).pipe(Effect.provide(NodeServices.layer));

describe("the result of a run", () => {
  it.live("is the last answer of the agent that did the work, also after the app was closed", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { runId } = yield* place.whileOpen((server) =>
        finish(place, server, work({}, { notChecked: ["The queue"] })),
      );
      const result = yield* place.whileOpen((server) => server.runResult({ runId }));
      expect(result.answer).toEqual({
        stepId: "build",
        name: "Mend the login",
        agent: "codex",
        line: "Made a plan",
        said: table,
        reused: false,
      });
      expect(result.files).toEqual([]);
      expect(result.open[0]).toBe("Not checked in “Review the change”: The queue.");
    }),
  );

  it.live("shows the line of the card when the agent said no more, or nothing", () =>
    Effect.gen(function* () {
      for (const said of ["", " Made a plan\n"]) {
        const place = yield* makeTestPlace;
        const answer = yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const { runId } = yield* finish(place, server, work({ said }));
            return (yield* server.runResult({ runId })).answer;
          }),
        );
        expect(answer).toMatchObject({ line: "Made a plan", said: null });
      }
    }),
  );

  it.live("is on a second path what it took over, without the lines of the app", () =>
    Effect.gen(function* () {
      const { at, home } = yield* makeHome;
      const place = yield* makeTestPlace;
      const made = [{ path: "~/plan.md", what: "the plan" }];
      const result = yield* place
        .whileOpen(
          Effect.fnUntraced(function* (server) {
            const first = yield* finish(place, server, work({ made, notChecked: ["Sundays"] }));
            const from = { runId: first.runId, stepId: "tests", kind: "redo", note: "" } as const;
            const second = yield* server.branchFrom({ ...from, by: null });
            yield* watchUntil(server, first.workId, ({ runs }: WorkView) => runs.length === 2);
            return yield* server.runResult(second);
          }),
        )
        .pipe(Effect.provideService(HostProcess.HomeDirectory, home));
      expect(result.answer).toMatchObject({ stepId: "build", said: table, reused: true });
      expect(result.files).toMatchObject([{ opens: at("plan.md"), name: "Mend the login" }]);
    }),
  );
});

describe("a file outside that an agent told of", () => {
  /** What a finished run says of these paths, and once more after `meanwhile`. */
  const look = Effect.fnUntraced(function* (
    home: string,
    paths: readonly string[],
    meanwhile: Effect.Effect<void, PlatformError> = Effect.void,
  ) {
    const place = yield* makeTestPlace;
    const made = paths.map((path) => ({ path, what: "the plan" }));
    return yield* place
      .whileOpen(
        Effect.fnUntraced(function* (server) {
          const { runId } = yield* finish(place, server, work({ made }));
          const before = yield* server.runResult({ runId });
          yield* meanwhile;
          return [before.files, (yield* server.runResult({ runId })).files] as const;
        }),
      )
      .pipe(Effect.provideService(HostProcess.HomeDirectory, home));
  });
  const unknown = { opens: null, kind: null, size: null, changedAt: null, changedSinceStart: null };

  it.live("is looked at each time, and is gone when somebody removed it", () =>
    Effect.gen(function* () {
      const { fs, home, at } = yield* makeHome;
      const old = 1_577_836_800;
      yield* fs.writeFileString(at("old.md"), "old");
      yield* fs.utimes(at("old.md"), old, old);
      const paths = ["~/plan.md", at("old.md"), at("plan.md")];
      const [before, after] = yield* look(
        home,
        paths,
        Effect.andThen(fs.remove(at("plan.md")), fs.writeFileString(at("old.md"), "newer")),
      );
      const told = { what: "the plan", stepId: "build", name: "Mend the login" };
      // One file with two names stands there once, as it was told last.
      expect(before).toEqual([
        {
          ...told,
          path: at("plan.md"),
          state: "there",
          opens: at("plan.md"),
          kind: "file",
          size: 13,
          changedAt: expect.any(String),
          changedSinceStart: expect.any(Boolean),
        },
        {
          ...told,
          path: at("old.md"),
          state: "there",
          opens: at("old.md"),
          kind: "file",
          size: 3,
          changedAt: "2020-01-01T00:00:00.000Z",
          changedSinceStart: false,
        },
      ]);
      expect(after[0]).toEqual({ ...told, path: at("plan.md"), state: "gone", ...unknown });
      expect(after[1]).toMatchObject({ size: 5, changedSinceStart: true });
    }),
  );

  it.live("is not looked at when it leads to another computer or is no whole path", () =>
    Effect.gen(function* () {
      const { fs, home, at } = yield* makeHome;
      const paths = [
        "//server/share/plan.md",
        "\\\\server\\share\\plan.md",
        "plan.md",
        "../plan.md",
        "~other/plan.md",
        `${at("plan.md")}\n`.replace("plan", "pl\nan"),
      ];
      const [files] = yield* look(home, paths);
      expect(files).toHaveLength(paths.length);
      for (const file of files) expect(file).toMatchObject({ state: "notLooked", ...unknown });
      expect(yield* fs.exists(at("plan.md"))).toBe(true);
    }),
  );

  it.live("is not followed when it is a link", () =>
    Effect.gen(function* () {
      const { fs, home, at } = yield* makeHome;
      yield* fs.symlink(at("nowhere"), at("link"));
      yield* fs.makeDirectory(at("folder"));
      const [files] = yield* look(home, ["~/link", "~/folder"]);
      expect(files).toMatchObject([
        { state: "there", kind: "link", size: null },
        { state: "there", kind: "folder", size: null },
      ]);
    }),
  );
});

describe("what goes on to others", () => {
  const secret = "/data/shop/plan for ana.md";
  const paths = [secret, "~/Desktop/plan.md", "/Users/ana/notes/list.md"];
  const made = paths.map((path) => ({ path, what: "the plan" }));
  const events: readonly NumberedRunEvent[] = numbered([
    ...work(
      {
        made,
        result: `Wrote ${secret}, /Users/ana/Desktop/plan.md and ~/notes/list.md`,
        notChecked: [`Whether ${secret} opens`, "Whether /data/shop/plan for ana.md5 is right"],
      },
      { result: `Read ${secret}` },
    ),
    { type: "finished" },
  ]);

  // Telegram and a pull request are written from these two alone.
  it("has no told path and no answer in the view of a run and in its receipt", () => {
    const view = runView(runRecord(), events);
    const receipt = receiptOf(runRecord(), events, []);
    expect(view.steps[0]?.line).toBe("Wrote plan for ana.md, plan.md and list.md");
    expect(receipt.done[1]?.line).toBe("Approved: Read plan for ana.md");
    expect(receipt.notProved[0]).toContain("Whether plan for ana.md opens.");
    // Another file, whose name only begins like it.
    expect(receipt.notProved[1]).toContain("/data/shop/plan for ana.md5");
    const text = JSON.stringify([view, receipt]).replaceAll("plan for ana.md5", "");
    for (const words of [...paths, "/Users/ana", "~/", "Monday", "I read all of it"]) {
      expect(text).not.toContain(words);
    }
  });

  it("keeps the names of files in the project", () => {
    const told = ["src/list.ts", "/tmp", "~/list.md"].map((path) => ({ path, what: "" }));
    const result = "Changed src/list.ts, not /tmp/a";
    const view = runView(runRecord(), numbered(work({ made: told, result })));
    expect(view.steps[0]?.line).toBe(result);
  });

  it("has none at a limit either, where the last words of both sides are shown", () => {
    const refused = ended("review", { verdict: "sendBack", mustChange: `Mend ${secret}` });
    const limit: RunEvent = {
      type: "paused",
      stepId: "review",
      why: "loopLimit",
      text: "Still open.",
    };
    const stuck = numbered([
      started("build"),
      ended("build", { made, said: `It is in ${secret}` }),
      started("review"),
      refused,
      sentBack("review", 2),
      limit,
    ]);
    const { pause } = runView(runRecord(), stuck);
    expect(JSON.stringify(pause)).toContain("Mend plan for ana.md");
    expect(JSON.stringify(pause)).not.toContain(secret);
  });
});
