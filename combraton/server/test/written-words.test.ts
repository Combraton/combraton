// What the draft says after the person decided on the words that an agent wrote into one step.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { workflow } from "./examples.ts";
import { brief, change, mend, withWriter } from "./one-step.ts";

const words = { name: "Mend the sign in", brief, gives: "the mended sign in" };
const written = change(workflow, "build", words);
// A step that was just added: its name, its task and what it hands on are all empty.
const bare = change(workflow, "build", { name: "", brief: "", gives: "" });

// Of a name alone nothing else happens, so the edit itself has no sentence.
describe("a name that an agent wrote", () => {
  const named = change(workflow, "build", { name: words.name });
  const unnamed = change(workflow, "build", { name: "" });

  it.live("is taken, and nothing asks the person any more whose words stay", () =>
    withWriter(
      named,
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        yield* save(1, change(unnamed, "build", { name: "Mine" }));
        const { version, lastChange } = yield* answered();
        expect(lastChange).toContain("Say in the step whose words stay.");
        yield* save(version, named);
        const taken = yield* now();
        expect(taken.lastChange).toBe("You took the words of Claude Code in one step.");
        expect(taken.lastChanged?.at).toBe(taken.changedByHandAt);
      }),
      unnamed,
    ),
  );

  it.live("goes away again with “Go back”, and comes back with a redo", () =>
    withWriter(
      named,
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        const { version } = yield* answered();
        const back = yield* save(version, unnamed);
        expect((yield* now()).lastChange).toBe(
          "You went back to the words from before in one step.",
        );
        yield* save(back.version, named);
        expect((yield* now()).lastChange).toBe("You took the words of Claude Code in one step.");
      }),
      unnamed,
    ),
  );
});

describe("the words that the person keeps", () => {
  it.live("are only those of the fields where they wrote", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        const mine = change(bare, "build", { name: "Mine" });
        yield* save(1, mine);
        const { version } = yield* answered();
        // Undo takes the task and what it hands on out again.
        yield* save(version, mine);
        yield* server.stopDrawing({ workId });
        expect((yield* now()).lastChange).toBe("You kept your own words for the name of “Mine”.");
      }),
      bare,
    ),
  );

  it.live("can be none, when the fields are as they were before", () =>
    withWriter(
      written,
      Effect.fnUntraced(function* ({ server, workId, save, answered, now }) {
        yield* mend(server, workId);
        yield* save(1, change(bare, "build", { name: "Mine" }));
        const { version } = yield* answered();
        yield* save(version, bare);
        yield* server.stopDrawing({ workId });
        expect((yield* now()).lastChange).toBe(
          "You did not take the words of Claude Code in one step.",
        );
      }),
      bare,
    ),
  );
});
