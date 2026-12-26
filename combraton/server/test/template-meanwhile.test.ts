import type { Workflow } from "@combraton/drawing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type { Handlers } from "../src/index.ts";
import { workflow } from "./examples.ts";
import { makeTestPlace, projectId } from "./testkit.ts";

const shared = ".combraton/workflows/a.json";
const others = { ...workflow, useWhen: "Somebody else wrote this." };
const mine = { ...workflow, name: "Mine" };

const saveOver = (server: Handlers, replaces: string, seen: Workflow) =>
  server.saveTemplate({ projectId, workflow: mine, share: replaces === shared, replaces, seen });

const workflowOf = (server: Handlers, templateId: string) =>
  Effect.map(
    server.listTemplates({ projectId }),
    ({ templates }) => templates.find((one) => one.templateId === templateId)?.workflow,
  );

describe("a template that was opened to be changed", () => {
  it.live("is not saved over what somebody else did meanwhile, shared or not", () =>
    Effect.gen(function* () {
      const { project, whileOpen } = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.makeDirectory(`${project}/.combraton/workflows`, { recursive: true });
      yield* fs.writeFileString(`${project}/${shared}`, JSON.stringify(others));
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const first = { projectId, workflow: others, share: false, replaces: null };
          const own = (yield* server.saveTemplate(first)).template!.templateId;
          for (const templateId of [own, shared]) {
            const late = yield* Effect.flip(saveOver(server, templateId, workflow));
            expect(late).toMatchObject({ reason: "notNow" });
            expect(yield* workflowOf(server, templateId)).toEqual(others);
            const { template } = yield* saveOver(server, templateId, others);
            expect(template).toMatchObject({ templateId, workflow: mine });
            expect(yield* workflowOf(server, templateId)).toEqual(mine);
          }
          yield* server.removeTemplate({ projectId, templateId: own });
          const gone = yield* Effect.flip(saveOver(server, own, mine));
          expect(gone).toMatchObject({ reason: "notFound" });
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("is saved by one of two people in the same moment, and the other one hears of it", () =>
    Effect.gen(function* () {
      const { project, whileOpen } = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.makeDirectory(`${project}/.combraton/workflows`, { recursive: true });
      yield* fs.writeFileString(`${project}/${shared}`, JSON.stringify(workflow));
      yield* whileOpen(
        Effect.fnUntraced(function* (server) {
          const first = { projectId, workflow, share: false, replaces: null };
          const own = (yield* server.saveTemplate(first)).template!.templateId;
          for (const templateId of [own, shared]) {
            for (let round = 0; round < 10; round += 1) {
              const seen = (yield* workflowOf(server, templateId))!;
              const save = (name: string) =>
                server.saveTemplate({
                  projectId,
                  workflow: { ...workflow, name: `${name} ${round}` },
                  share: templateId === shared,
                  replaces: templateId,
                  seen,
                });
              const both = yield* Effect.forEach(
                ["One", "Two"],
                (name) => Effect.result(save(name)),
                {
                  concurrency: "unbounded",
                },
              );
              const saved = both.flatMap((one) =>
                one._tag === "Success" ? [one.success.template?.workflow] : [],
              );
              expect(saved).toHaveLength(1);
              expect(yield* workflowOf(server, templateId)).toEqual(saved[0]);
            }
          }
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
