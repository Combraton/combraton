// What the agent in the chat about a workflow reads of a command that the person stopped.
import { MOST_OUTPUT } from "@combraton/runner";
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { WorkflowReading } from "../src/index.ts";
import { checked, reviewed, started } from "./examples.ts";
import { onServer } from "./more-runs.ts";
import { key, talkAbout } from "./talk-about-work.ts";
import { pushAll, startWork, watchUntil } from "./testkit.ts";

const stopped = "You stopped this command.";
/** As the runner saves it: only the end of all that was printed. */
const saved = (printed: string) => `${printed}\n${stopped}`.slice(-MOST_OUTPUT);

describe("a stopped command in the chat about a workflow", () => {
  onServer("tells where it hung, without a key or the half of one", (place, server) =>
    Effect.gen(function* () {
      const { workId, runId } = yield* startWork(server);
      const lines = Array.from({ length: 900 }, (_, at) => `test ${at} passed, all is well`);
      const end = [`the key is ${key}`, "Waiting for localhost:5432", 'password="open sesame'];
      const whole = [...lines, ...end].join("\n");
      // The cut goes through a key: its last ten letters stay, with two line breaks.
      const rest = whole.slice(-(MOST_OUTPUT - stopped.length - 12));
      const output = saved(`${key}\n${rest}`);
      expect(output.startsWith(key.slice(-10))).toBe(true);
      yield* pushAll(place, runId, [...reviewed, started("tests"), checked(null, output)]);
      yield* watchUntil(server, workId, ({ runs }) => {
        const state = runs[0]?.steps[2]?.state;
        return state !== "waiting" && state !== "working";
      });
      const chatId = yield* talkAbout(server, workId);
      const { step } = yield* WorkflowReading;

      const first = yield* step(chatId, { stepId: "tests" });
      const count = Number(/^This is part 1 of (\d+)/.exec(first)?.[1] ?? 1);
      const parts = Array.from({ length: count - 1 }, (_, at) =>
        step(chatId, { stepId: "tests", part: at + 2 }),
      );
      const text = [first, ...(yield* Effect.all(parts))].join("\n");
      expect(text).toContain("The command was stopped.");
      expect(text).toContain("> Waiting for localhost:5432");
      expect(text).toContain(`> ${stopped}`);
      expect(text).toContain("Only the end of it is here.");
      expect(text).not.toContain(key.slice(-10));
      expect(text).not.toContain("sesame");
      expect(
        Math.max(...[first, ...(yield* Effect.all(parts))].map((one) => one.length)),
      ).toBeLessThan(10_000);
    }),
  );
});
