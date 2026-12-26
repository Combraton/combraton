import type { StartFrom, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { answers, byClaude, good, isDrawn, says } from "./drawing-agents.ts";
import { workflow } from "./examples.ts";
import { goal, makeTestPlace, projectId, setup, type TestPlace, watchUntil } from "./testkit.ts";

const nextGoal = "The login fails on Mondays too.";

/** The rows of the sidebar as soon as they are as the test wants them. */
const untilArchived = (server: Handlers, workId: string) =>
  server.watchAllWork({}).pipe(
    Stream.filter((update) =>
      (update.type === "whole" ? update.rows : [update.row]).some(
        (row) => row.workId === workId && row.archived,
      ),
    ),
    Stream.runHead,
    Effect.timeout("5 seconds"),
  );

const isArchived = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const first = yield* Stream.runHead(server.watchAllWork({}));
  if (first._tag === "None" || first.value.type !== "whole") throw new Error("No rows came.");
  return first.value.rows.find((row) => row.workId === workId)?.archived;
});

/** A draft that an agent drew for the first goal. */
const oldDraft = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  place.agents.answer = answers(place, says(good));
  const { workId } = yield* server.createWork({ projectId, goal, from: byClaude, chatId: null });
  return yield* watchUntil(server, workId, isDrawn);
});

const newGoal = (server: Handlers, old: WorkView, from: StartFrom = byClaude) =>
  server.createWork({
    projectId,
    goal: nextGoal,
    from,
    chatId: null,
    replaces: { workId: old.workId, seen: old.version },
  });

/** Lets another drawing take the place of one, so that everything asked for before it is done. */
const settle = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const last = yield* oldDraft(place, server);
  yield* newGoal(server, last, { kind: "workflow", workflow });
  yield* untilArchived(server, last.workId);
});

describe("a work that takes the place of a draft", () => {
  it.live("puts the draft into the archive when its drawing is there, and not before", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const old = yield* oldDraft(place, server);
          expect(old).toMatchObject({
            changedByHand: false,
            drawnBy: { agent: "claude", model: "claude-haiku-5-5" },
          });
          place.agents.answer = () => Effect.never;
          const { workId } = yield* newGoal(server, old);
          yield* watchUntil(server, workId, (work) => !!work.drawnBy?.chatId);
          expect(yield* isArchived(server, old.workId)).toBe(false);
          yield* server.stopDrawing({ workId });
          place.agents.answer = answers(place, says(good));
          yield* server.askForChange({ workId, words: "" });
          yield* untilArchived(server, old.workId);
          expect(yield* watchUntil(server, workId, isDrawn)).toMatchObject({
            goal: nextGoal,
            state: "draft",
          });
          // The person can take it out again, and it stays there.
          yield* server.archiveWork({ workId: old.workId, archived: false });
          yield* server.askForChange({ workId, words: "Shorter" });
          yield* settle(place, server);
          expect(yield* isArchived(server, old.workId)).toBe(false);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("puts it away at once when the drawing is a template", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const old = yield* oldDraft(place, server);
          yield* newGoal(server, old, { kind: "workflow", workflow });
          yield* untilArchived(server, old.workId);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("leaves it where it is when the agent cannot draw, or the person stops it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const old = yield* oldDraft(place, server);
          place.agents.answer = () => Effect.succeed(says("I cannot do that."));
          const failed = yield* newGoal(server, old);
          expect((yield* watchUntil(server, failed.workId, isDrawn)).state).toBe("couldNotDraw");
          place.agents.answer = () => Effect.never;
          const stopped = yield* newGoal(server, old);
          yield* server.stopDrawing(stopped);
          yield* settle(place, server);
          expect(yield* isArchived(server, old.workId)).toBe(false);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("still does it when the app was started again in between", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { old, workId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const draft = yield* oldDraft(place, server);
          place.agents.answer = () => Effect.never;
          const made = yield* newGoal(server, draft);
          yield* watchUntil(server, made.workId, (work) => !!work.drawnBy?.chatId);
          return { old: draft, workId: made.workId };
        }),
      );
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          expect((yield* watchUntil(server, workId, isDrawn)).state).toBe("couldNotDraw");
          expect(yield* isArchived(server, old.workId)).toBe(false);
          place.agents.answer = answers(place, says(good));
          yield* server.askForChange({ workId, words: "" });
          yield* untilArchived(server, old.workId);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("never puts away one that ran, was changed or is changed meanwhile", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* server.saveProjectSetup({ projectId, setup });
          const [ran, edited, asked] = [
            yield* oldDraft(place, server),
            yield* oldDraft(place, server),
            yield* oldDraft(place, server),
          ];
          place.agents.answer = () => Effect.never;
          const made = yield* Effect.forEach([ran, edited, asked], (old) => newGoal(server, old));
          yield* server.startRun({ workId: ran.workId, seen: ran.version });
          const { workId, version: basedOn, values } = edited;
          const renamed = { ...workflow, name: "Mine" };
          yield* server.changeWorkflow({ workId, basedOn, workflow: renamed, values });
          expect((yield* watchUntil(server, workId, () => true)).changedByHand).toBe(true);
          yield* server.askForChange({ workId: asked.workId, words: "Shorter" });
          const itsChat = asked.drawnBy?.chatId;
          yield* watchUntil(
            server,
            asked.workId,
            ({ drawnBy }) => !!drawnBy?.chatId && drawnBy.chatId !== itsChat,
          );
          const said: unknown[] = [];
          for (const work of made) {
            yield* server.stopDrawing(work);
            place.agents.answer = answers(place, says(good));
            yield* server.askForChange({ ...work, words: "" });
            const shown = yield* watchUntil(server, work.workId, (now) => !!now.oldDraftStays);
            said.push(shown.oldDraftStays);
          }
          expect(said).toEqual([
            "“Mend the login” was started in the meantime, so it stays.",
            "“Mine” was changed in the meantime, so it stays.",
            "“Mend the login” is being changed right now, so it stays.",
          ]);
          yield* settle(place, server);
          for (const [name, old] of Object.entries({ ran, edited, asked })) {
            expect(yield* isArchived(server, old.workId), name).toBe(false);
          }
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live(
    "leaves it where it is when the new goal comes a day later and it was changed or ran",
    () =>
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const [ran, edited, same] = yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            yield* server.saveProjectSetup({ projectId, setup });
            const drafts = yield* Effect.all([
              oldDraft(place, server),
              oldDraft(place, server),
              oldDraft(place, server),
            ]);
            const [first, { workId, version: basedOn, values }] = drafts;
            place.agents.answer = () => Effect.never;
            yield* server.startRun({ workId: first.workId, seen: first.version });
            const renamed = { ...workflow, name: "Mine" };
            yield* server.changeWorkflow({ workId, basedOn, workflow: renamed, values });
            return drafts;
          }),
        );
        // The app was closed. The page still has the choice from before with the old `seen`.
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const said: unknown[] = [];
            for (const old of [ran, edited]) {
              const { workId } = yield* newGoal(server, old, { kind: "workflow", workflow });
              const shown = yield* watchUntil(server, workId, (now) => !!now.oldDraftStays);
              said.push(shown.oldDraftStays);
            }
            expect(said).toEqual([
              "“Mend the login” was started in the meantime, so it stays.",
              "“Mine” was changed in the meantime, so it stays.",
            ]);
            yield* newGoal(server, same, { kind: "workflow", workflow });
            yield* untilArchived(server, same.workId);
            expect(yield* isArchived(server, ran.workId)).toBe(false);
            expect(yield* isArchived(server, edited.workId)).toBe(false);
          }),
        );
      }).pipe(Effect.scoped),
  );

  it.live("begins also when the old one is not there any more", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const old = yield* oldDraft(place, server);
          place.agents.answer = answers(place, says(good));
          const { workId } = yield* newGoal(server, { ...old, workId: "gone" });
          yield* watchUntil(server, workId, isDrawn);
          yield* settle(place, server);
          expect(yield* watchUntil(server, workId, () => true)).toMatchObject({
            state: "draft",
            oldDraftStays: null,
          });
        }),
      );
    }).pipe(Effect.scoped),
  );
});
