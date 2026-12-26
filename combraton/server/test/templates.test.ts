import { builtInTemplates, type Workflow } from "@combraton/drawing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { makeTestPlace, projectId, watchUntil } from "./testkit.ts";

const save = (
  server: Handlers,
  how: { readonly workflow?: Workflow; readonly share?: boolean; readonly replaces?: string } = {},
) => server.saveTemplate({ projectId, workflow, share: false, replaces: null, ...how });
/** The templates that did not come with the app. */
const added = (server: Handlers) =>
  Effect.map(server.listTemplates({ projectId }), ({ templates }) =>
    templates.slice(builtInTemplates.length),
  );

const scoped = <A, E>(test: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | Scope.Scope>) =>
  test.pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("the person's own templates", () => {
  it.live("stay after a restart, can be used, replaced and removed", () =>
    scoped(
      Effect.gen(function* () {
        const { whileOpen } = yield* makeTestPlace;
        const templateId = yield* whileOpen(
          Effect.fnUntraced(function* (server) {
            const { template, problems } = yield* save(server);
            expect(problems).toEqual([]);
            expect(template).toMatchObject({ from: "yours", workflow });
            return template!.templateId;
          }),
        );
        yield* whileOpen(
          Effect.fnUntraced(function* (server) {
            expect(yield* added(server)).toEqual([{ templateId, from: "yours", workflow }]);
            const renamed = { ...workflow, name: "Mend a login" };
            yield* save(server, { workflow: renamed, replaces: templateId });
            expect(yield* added(server)).toEqual([
              { templateId, from: "yours", workflow: renamed },
            ]);
            const from = { kind: "template", templateId, values: {} } as const;
            const made = yield* server.createWork({ projectId, goal: "", from, chatId: null });
            const work = yield* watchUntil(server, made.workId, () => true);
            expect(work.origin).toEqual({ kind: "template", templateId, name: "Mend a login" });
            yield* server.removeTemplate({ projectId, templateId });
            expect(yield* added(server)).toEqual([]);
            const gone = yield* Effect.flip(server.removeTemplate({ projectId, templateId }));
            expect(gone.reason).toBe("notFound");
          }),
        );
      }),
    ),
  );

  it.live("are never saved with something that must be fixed", () =>
    scoped(
      Effect.gen(function* () {
        const { whileOpen } = yield* makeTestPlace;
        yield* whileOpen(
          Effect.fnUntraced(function* (server) {
            const broken = { ...workflow, loops: [{ from: "review", backTo: "build", max: 9 }] };
            for (const share of [true, false]) {
              const { template, problems } = yield* save(server, { workflow: broken, share });
              expect(template).toBeNull();
              expect(problems).toMatchObject([{ rule: 7, level: "mustFix" }]);
            }
            expect(yield* added(server)).toEqual([]);
          }),
        );
      }),
    ),
  );

  it.live("never take the place of one that comes with the app", () =>
    scoped(
      Effect.gen(function* () {
        const { whileOpen } = yield* makeTestPlace;
        yield* whileOpen(
          Effect.fnUntraced(function* (server) {
            const templateId = "build-then-review";
            const errors = [
              yield* Effect.flip(save(server, { replaces: templateId })),
              yield* Effect.flip(server.removeTemplate({ projectId, templateId })),
            ];
            expect(errors.map(({ reason }) => reason)).toEqual(["wrongInput", "wrongInput"]);
          }),
        );
      }),
    ),
  );
});

describe("a template from words", () => {
  it.live("is drawn by the agent, checked and not saved", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const said = JSON.stringify(workflow);
        place.agents.answer = () => Effect.succeed({ result: "Done", said });
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const words = "Mend a login";
            const by = { agent: "codex", model: "gpt-6-luna" } as const;
            const check = yield* server.describeTemplate({ projectId, words, ...by });
            expect(check).toEqual({ workflow, problems: [], canRun: true });
            expect(yield* added(server)).toEqual([]);
          }),
        );
        expect(place.agents.asked).toMatchObject([
          { agent: "codex", model: "gpt-6-luna", files: "reads" },
        ]);
        expect(place.agents.asked[0]?.brief).toContain("wants\nMend a login");
      }),
    ),
  );

  it.live("is refused at once when nothing is described", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const call = place.whileOpen((server) =>
          Effect.flip(
            server.describeTemplate({ projectId, words: " \n", agent: "claude", model: null }),
          ),
        );
        expect((yield* call).message).toBe("Nothing is described yet.");
        expect(place.agents.asked).toEqual([]);
      }),
    ),
  );

  it.live("stops the agent when the page goes away", () =>
    scoped(
      Effect.gen(function* () {
        const place = yield* makeTestPlace;
        const isAsked = yield* Deferred.make<void>();
        place.agents.answer = () =>
          Deferred.succeed(isAsked, undefined).pipe(Effect.andThen(Effect.never));
        yield* place.whileOpen(
          Effect.fnUntraced(function* (server) {
            const input = {
              projectId,
              words: "Mend a login",
              agent: "claude",
              model: null,
            } as const;
            const page = yield* Effect.forkChild(server.describeTemplate(input));
            yield* Deferred.await(isAsked);
            yield* Fiber.interrupt(page);
            const [step] = place.agents.asked;
            const end = yield* place.steps.waitForStep({ key: step!.key, chatId: "chat-1" });
            expect(end.outcome).toBe("stopped");
          }),
        );
      }),
    ),
  );
});
