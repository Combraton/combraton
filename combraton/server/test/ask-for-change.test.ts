import type { Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import {
  createWork,
  makeTestPlace,
  projectId,
  setup,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

/** The same drawing, but the tests come before the review. */
const other: Workflow = {
  ...workflow,
  steps: workflow.steps.map((step) =>
    step.id === "review"
      ? { ...step, after: ["tests"] }
      : step.id === "tests"
        ? { ...step, after: ["build"] }
        : step.id === "decide"
          ? { ...step, after: ["review"] }
          : step,
  ),
};
const says = (drawing: unknown) => () =>
  Effect.succeed({ result: "Done", said: JSON.stringify(drawing) });
const isDrawn = (work: WorkView) => work.state !== "drawing";

const askFor = Effect.fnUntraced(function* (server: Handlers, workId: string, words: string) {
  yield* server.askForChange({ workId, words });
  return yield* watchUntil(server, workId, isDrawn);
});

const withWork = <A, E>(
  place: TestPlace,
  work: (server: Handlers, workId: string) => Effect.Effect<A, E>,
) =>
  place.whileOpen((server) =>
    Effect.flatMap(createWork(server), ({ workId }) => work(server, workId)),
  );

describe("a change in words", () => {
  it.live("gives the agent the drawing and the words, and says what is different", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = says(other);
      const work = yield* withWork(place, (server, workId) =>
        askFor(server, workId, " Test it before the review "),
      );
      expect(work).toMatchObject({
        state: "draft",
        workflow: other,
        canRun: true,
        origin: { kind: "person" },
      });
      expect(work.lastChange).toBe("Claude now checks after the tests run.");
      const [asked] = place.agents.asked;
      // Nobody drew here before, so the first agent that is ready does it.
      expect(asked).toMatchObject({ agent: "claude", files: "reads" });
      expect(asked?.brief).toContain(
        "What the person wants to be different\nTest it before the review",
      );
      for (const { name } of workflow.steps) expect(asked?.brief).toContain(`"name": "${name}"`);
    }).pipe(Effect.scoped),
  );

  it.live("keeps the drawing when the new one cannot run", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = says({ ...workflow, steps: workflow.steps.slice(0, 1), loops: [] });
      const work = yield* withWork(place, (server, workId) => askFor(server, workId, "Shorter"));
      expect(place.agents.asked).toHaveLength(3);
      expect(work).toMatchObject({ state: "draft", workflow, canRun: true, sentBack: 2 });
      expect(work.lastChange).toMatch(
        /^The drawing is as it was\. Claude tried 3 times, but its drawing does not work\. .+ Say it in other words\.$/,
      );
    }).pipe(Effect.scoped),
  );

  it.live("says it when the agent changed nothing, or only words", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = says(workflow);
      const same = yield* withWork(place, (server, workId) => askFor(server, workId, "Better"));
      expect(same.lastChange).toBe("Claude left the drawing as it was.");
      place.agents.answer = says({ ...workflow, name: "Mend the sign in" });
      const words = yield* withWork(place, (server, workId) => askFor(server, workId, "Rename"));
      expect(words.lastChange).toBe("Only names and descriptions are different now.");
      expect(words.title).toBe("Mend the sign in");
    }).pipe(Effect.scoped),
  );

  it.live("is refused without words, and when no agent is ready", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* withWork(
        place,
        Effect.fnUntraced(function* (server, workId) {
          const empty = yield* Effect.flip(server.askForChange({ workId, words: " " }));
          expect(empty.nextAction).toBe("Say what should be different.");
          place.agents.ready = [];
          const nobody = yield* Effect.flip(server.askForChange({ workId, words: "Shorter" }));
          expect(nobody.message).toBe("No agent is ready to draw.");
          const work = yield* watchUntil(server, workId, () => true);
          expect(work).toMatchObject({ state: "draft", canRun: true });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("counts for the next run when one goes on now", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = says(other);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const { workId } = yield* startWork(server);
          yield* server.askForChange({ workId, words: "Test it first" });
          const work = yield* watchUntil(server, workId, ({ lastChange }) => lastChange !== null);
          expect(work.lastChange).toMatch(/The run that goes on now keeps its drawing\.$/);
          expect(work.workflow).toEqual(other);
          expect(work.runs[0]?.workflow).toEqual(workflow);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
