import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { workflow } from "./examples.ts";
import { goal, makeTestPlace, projectId, watchUntil } from "./testkit.ts";

it.live("every agent that draws is given the project's own rules", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const said = JSON.stringify(workflow);
    place.agents.answer = () => Effect.succeed({ result: "Done", said });
    const text = "Always run the tests before asking me.";
    yield* place.whileOpen((server) => server.saveDrawingRules({ projectId, text: `\n${text}  ` }));
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        expect((yield* server.getProject({ projectId })).drawingRules).toBe(text);
        const from = { kind: "agent", agent: "codex", model: null } as const;
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
        yield* watchUntil(server, workId, ({ state }) => state === "draft");
        expect(place.agents.asked[0]?.brief).toContain(`unless they break a rule above.\n${text}`);
        expect(place.agents.asked[0]?.model).toBeUndefined();
        yield* server.saveDrawingRules({ projectId, text: "" });
        expect((yield* server.getProject({ projectId })).drawingRules).toBe("");
      }),
    );
  }).pipe(Effect.scoped),
);

it.live("rules that are too long are refused, and the old ones stay", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveDrawingRules({ projectId, text: "Short." });
        const text = "x".repeat(4001);
        const refused = yield* Effect.flip(server.saveDrawingRules({ projectId, text }));
        expect(refused).toMatchObject({
          reason: "wrongInput",
          message: "These rules have 4,001 characters. At most 4,000 fit.",
          nextAction: "Keep only what every drawing in this project needs.",
        });
        expect((yield* server.getProject({ projectId })).drawingRules).toBe("Short.");
        const gone = yield* Effect.flip(server.saveDrawingRules({ projectId: "gone", text: "" }));
        expect(gone.reason).toBe("notFound");
      }),
    );
  }).pipe(Effect.scoped),
);
