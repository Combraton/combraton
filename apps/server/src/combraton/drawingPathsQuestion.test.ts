// What a second path keeps of the answers that the person gave on the first one.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  cards,
  checkStep,
  isOver,
  makePlace,
  onThisComputer,
  questionStep,
  sayYes,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";

const slow = 60_000;
const agents = {
  "The plan": writes("plan of today.txt", () => "all"),
  "The build": writes("built é.txt", (brief) => (brief.includes("smaller") ? "small" : "large")),
};
const from = (runId: string, stepId: string) =>
  ({ runId, stepId, kind: "branch", note: "Keep it smaller.", by: null }) as const;

it.live(
  "keeps the answer of a question beside the step that it goes on from",
  () =>
    Effect.gen(function* () {
      const { told, open } = yield* makePlace(agents);
      const both = ["plan", "question"];
      const drawn = [
        agentStep("plan"),
        questionStep("question", []),
        agentStep("build", { after: both }),
        checkStep("check", "built é.txt", ["build"]),
      ];
      yield* open((app) =>
        Effect.gen(function* () {
          const { workId, runId } = yield* startWork(app, drawn);
          yield* sayYes(app, workId, "first");
          yield* app.until(workId, "first", isOver);
          yield* app.server.branchFrom(from(runId, "plan"));
          yield* app.until(workId, "second", isOver);
          expect(told).toHaveLength(3);
          expect(told[2]?.brief).toContain("The person was asked: Go on?\nThe answer: Yes");
        }),
      );
    }).pipe(onThisComputer),
  slow,
);

it.live(
  "goes on after a check and after a question, and does not call the old check a proof",
  () =>
    Effect.gen(function* () {
      const { told, open } = yield* makePlace(agents);
      const drawn = [
        agentStep("plan"),
        checkStep("check", "plan of today.txt", ["plan"]),
        questionStep("question", ["check"]),
        agentStep("build", { after: ["question"] }),
        checkStep("last check", "built é.txt", ["build"]),
      ];
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const works = yield* Effect.all([startWork(app, drawn), startWork(app, drawn)]);
          for (const [index, stepId] of ["check", "question"].entries()) {
            const { workId = "", runId = "" } = works[index] ?? {};
            yield* sayYes(app, workId, "first");
            yield* until(workId, "first", isOver);
            const { runId: secondId } = yield* server.branchFrom(from(runId, stepId));
            if (stepId === "check") yield* sayYes(app, workId, "second");
            const second = yield* until(workId, "second", isOver);
            expect(cards(second).slice(0, 2)).toEqual([
              "plan taken done: Wrote all",
              "check taken done: Passed on the first path, not run here.",
            ]);
            expect(cards(second)[3]).toBe("build done: Wrote small");
            const { proved, notProved } = yield* server.receipt({ runId: secondId });
            expect(proved.map(({ name }) => name)).toEqual(["The last check"]);
            expect(notProved).toContain("“The check” ran only on the first path, not here.");
            expect(told.at(-1)?.brief).toContain('The person was asked "Go on?" and said: Yes');
          }
        }),
      );
    }).pipe(onThisComputer),
  slow,
);
