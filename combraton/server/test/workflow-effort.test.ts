// How hard the agent of the chat about a workflow thinks: what the person chose, or a sentence that says why not.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { createWork, makeTestPlace } from "./testkit.ts";

const words = "Why did the review send it back?";

it.live(
  "the effort of a chat is what the person chose, and one that the model lacks is refused",
  () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { talk } = place.agents;
      place.agents.vagueModel = "gpt-vague";
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* createWork(server);
          const say = (model: string | null, effort?: string) =>
            server.askWorkflow({
              workId,
              words,
              by: { agent: "codex", model, ...(effort === undefined ? {} : { effort }) },
            });
          expect(yield* Effect.flip(say(null, "xhigh"))).toMatchObject({
            message: "This model does not offer the effort “Extra High”.",
            nextAction: "Choose another effort.",
          });
          expect((yield* Effect.flip(say("gpt-vague", "high"))).reason).toBe("agentFailed");
          expect(talk.begun).toEqual([]);

          const { chatId } = yield* say(null, "high");
          expect(talk.begun[0]).toMatchObject({ agent: "codex", model: null, effort: "high" });
          yield* say("gpt-6-luna", "low");
          yield* say("gpt-6-luna");
          const by = { agent: "codex", model: "gpt-6-luna" };
          expect(talk.written.map(({ questionId: _new, ...rest }) => rest)).toEqual([
            { chatId, text: words, by: { ...by, effort: "low" } },
            { chatId, text: words, by },
          ]);
        }),
      );
    }).pipe(Effect.scoped),
);
