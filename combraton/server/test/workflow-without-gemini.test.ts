// Gemini does not answer in the chat about a workflow, as long as nobody has tried that it cannot write there.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ask, byClaude, good, isDrawn, says } from "./drawing-agents.ts";
import { createWork, makeTestPlace, watchUntil } from "./testkit.ts";

const words = "Why did the review send it back?";
const gemini = { agent: "gemini", model: null } as const;

describe("the chat about a workflow, with Gemini", () => {
  it.live("is refused in a sentence when the person chooses it, also in a chat that is there", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { talk } = place.agents;
      place.agents.ready = ["gemini", "claude"];
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const say = (by: typeof gemini | null) =>
            Effect.flip(server.askWorkflow({ workId, words, by }));
          const refusal = {
            message: "Gemini cannot answer here yet. Nobody has checked that it only reads.",
            nextAction: "Choose Claude Code, Codex or MiniMax.",
          };
          expect(yield* say(gemini)).toMatchObject(refusal);
          expect(talk.begun).toEqual([]);

          yield* server.askWorkflow({ workId, words, by: null });
          expect(talk.begun[0]).toMatchObject({ agent: "claude" });
          expect(yield* say(gemini)).toMatchObject(refusal);
          expect(talk.written).toEqual([]);

          place.agents.ready = ["gemini"];
          const other = yield* createWork(server);
          const nobody = server.askWorkflow({ workId: other.workId, words, by: null });
          expect(yield* Effect.flip(nobody)).toMatchObject({
            message: "No agent that can answer here is ready.",
            nextAction: "Sign in to Claude Code, Codex or MiniMax in the settings.",
          });
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("has another agent when Gemini drew", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.succeed(says(good));
      place.agents.ready = ["gemini", "codex"];
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server, { ...byClaude, ...gemini } as typeof byClaude);
          yield* watchUntil(server, workId, isDrawn);
          yield* server.askWorkflow({ workId, words, by: null });
          expect(place.agents.talk.begun[0]).toMatchObject({ agent: "codex", model: null });
        }),
      );
    }).pipe(Effect.scoped),
  );
});
