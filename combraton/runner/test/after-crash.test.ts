// What the second agent is told when the first one crashed, also when the app stopped in between.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { RunFolders, RunWork, StepRunner } from "../src/index.ts";
import { agent, did } from "./drawings.ts";
import { makeMoves, provided } from "./run-kit.ts";

const step = {
  kind: "agent",
  title: "a",
  agent: "claude",
  brief: "b",
  projectId: "p",
  files: "changes",
} as const;

it.live.each([
  ["was not announced yet", false],
  ["was announced and had not started", true],
] as const)("tells a second agent all that the first one knew and heard, when it %s", ([, known]) =>
  provided(
    Effect.gen(function* () {
      const told: string[] = [];
      const moves = yield* makeMoves([agent("a")], {
        a: Effect.fnUntraced(function* ({ brief }, chat) {
          told.push(brief);
          if (told.length > 1) return { result: "Did it" };
          yield* chat.personSays("Only small birds");
          return yield* Effect.die("crash");
        }),
      });
      yield* Effect.gen(function* () {
        const filesBefore = yield* (yield* RunFolders).save(moves.folder);
        const runner = yield* StepRunner;
        const first = { ...step, folder: moves.folder, key: "run-1/a/2" };
        const { chatId } = yield* runner.startStep(first);
        const about = { stepId: "a", round: 2 };
        moves.save(
          ...did("a"),
          { type: "sentBack", from: "b", to: "a", round: 2, note: "Name the birds" },
          { type: "stepStarted", ...about, chatId, brief: "b", filesBefore },
        );
        if (known) {
          moves.save({
            type: "stepStarting",
            ...about,
            again: true,
            filesBefore,
            chatId: null,
          });
        }
        yield* (yield* RunWork).move(moves.input);
        expect(told[1]).toContain("Your work was sent back.");
        expect(told[1]).toContain("Name the birds");
        expect(told[1]).toContain("The person said to your step: Only small birds");
        const personSaid = [{ text: "Only small birds" }];
        expect(moves.events().at(-1)).toMatchObject({ end: { outcome: "done", personSaid } });
      }).pipe(Effect.provide(moves.layer));
    }),
  ),
);
