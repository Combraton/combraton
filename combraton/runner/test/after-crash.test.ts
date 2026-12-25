// What the second agent is told when the first one crashed, also when the app stopped in between.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { RunFolders, RunWork, StepRunner } from "../src/index.ts";
import { agent, did } from "./drawings.ts";
import { live, makeMoves, provided } from "./run-kit.ts";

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

live(
  "tells the later steps once what both agents heard, when the app stops while the second works",
  () =>
    provided(
      Effect.gen(function* () {
        const told: string[] = [];
        let starts = 0;
        const moves = yield* makeMoves([agent("a"), agent("b", ["a"])], {
          a: Effect.fnUntraced(function* (_step, chat) {
            starts += 1;
            yield* chat.personSays(`Wish ${starts}`);
            return starts === 1 ? yield* Effect.die("crash") : { result: "Did it" };
          }),
          b: ({ brief }) => Effect.sync(() => told.push(brief)).pipe(Effect.as({ result: "Done" })),
        });
        yield* Effect.gen(function* () {
          const filesBefore = yield* (yield* RunFolders).save(moves.folder);
          const runner = yield* StepRunner;
          const key = "run-1/a/1";
          const first = yield* runner.startStep({ ...step, folder: moves.folder, key });
          yield* runner.waitForStep(first);
          const again = { ...step, folder: moves.folder, key: `${key}/again` };
          const second = yield* runner.startStep(again);
          const about = { stepId: "a", round: 1 };
          moves.save(
            { type: "stepStarted", ...about, chatId: first.chatId, brief: "b", filesBefore },
            { type: "agentRestarted", ...about, chatId: second.chatId, brief: "b" },
          );
          const { move } = yield* RunWork;
          yield* move(moves.input);
          expect(starts).toBe(2);
          const personSaid = [{ text: "Wish 1" }, { text: "Wish 2" }];
          expect(moves.events().at(-1)).toMatchObject({ end: { outcome: "done", personSaid } });
          yield* move(moves.input);
          const lines = [1, 2].map((wish) => `The person said to the step "a": Wish ${wish}`);
          expect(told[0]).toContain(lines.join("\n\n"));
          expect(told[0]?.match(/Wish/g)).toHaveLength(2);
        }).pipe(Effect.provide(moves.layer));
      }),
    ),
);
