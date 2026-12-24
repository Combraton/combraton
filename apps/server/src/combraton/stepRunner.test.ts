import { StepRunner } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { describeSlot, slotBriefs } from "../../../../combraton/runner/test/slot-suite.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import type { MadeUpAgent } from "./agentTestkit.ts";
import { git, read, write } from "./folderTestkit.ts";
import {
  doStep,
  type HandBack,
  layerStepRunnerWith,
  makeRunFolder,
  said,
  step,
  withTurns,
} from "./stepRunnerTestkit.ts";

const nothing = { notes: [] };

/** An agent that does what the slot suite asks for, and hands its results back as data. */
const obedient =
  (handBack: HandBack): MadeUpAgent =>
  ({ chatId, folder, text, mayI }) => {
    const answer = (value: object) =>
      handBack(chatId, { ...nothing, ...value }).pipe(Effect.as(said));
    const [brief = ""] = Object.values(slotBriefs).filter((one) => text.startsWith(one));
    switch (brief) {
      case slotBriefs.writes:
        return Effect.suspend(() => {
          write(folder, "started.txt", `${read(folder, "started.txt") ?? ""}started\n`);
          return answer({ result: "Wrote the file" });
        });
      case slotBriefs.waits:
        return Effect.never;
      case slotBriefs.crashes:
        // What the app makes of an agent whose process was killed.
        return Effect.succeed({
          failure: { class: "transport_error", message: "Claude Code process terminated" },
        });
      case slotBriefs.asks:
        return Effect.gen(function* () {
          if (!(yield* mayI("touch permitted.txt")))
            return yield* answer({ result: "Was refused" });
          write(folder, "permitted.txt", "yes\n");
          return yield* answer({ result: "Made it" });
        });
      case slotBriefs.approves:
        return answer({ result: "Looks good", verdict: "approved", mustChange: "" });
      case slotBriefs.sendsBack:
        return answer({
          result: "Found a problem",
          verdict: "sendBack",
          mustChange: "The file needs a title",
        });
      default:
        return Effect.succeed(said);
    }
  };

describeSlot({
  name: "the runner of the app",
  layer: layerStepRunnerWith(obedient),
  makeRepository: makeRunFolder,
  // `RunFolders` takes only its own points in the folder of a run. One of a chat names the turn after
  // which a copy ends, and git itself shows what is in it.
  restore: Effect.fnUntraced(
    function* ({ folder, to }) {
      yield* git(folder, "fetch", "--quiet", to.folder, to.ref);
      yield* git(folder, "add", "--all");
      yield* git(folder, "read-tree", "--reset", "-u", "FETCH_HEAD");
    },
    Effect.provide(VcsProcess.layer),
    Effect.orDie,
  ),
});

describe("the answer of an agent", () => {
  it.live("is asked for once more in the same chat, and counts then", () =>
    withTurns(
      (handBack) => [
        () => Effect.succeed({ said: "I forgot the tool." }),
        ({ chatId }) =>
          handBack(chatId, { ...nothing, result: "Built it" }).pipe(Effect.as({ said: "Here." })),
      ],
      Effect.fnUntraced(function* (folder, texts) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "done", result: "Built it" });
        expect(end.said).toBe("I forgot the tool.\n\nHere.");
        expect(texts).toHaveLength(2);
        expect(texts[0]).toMatch(/^Build it/);
        expect(texts[1]).toMatch(/^You ended without handing back the result/);
      }),
    ),
  );

  it.live("is not asked for a third time", () =>
    withTurns(
      () => [],
      Effect.fnUntraced(function* (folder, texts) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "failed", why: "noResult" });
        expect(texts).toHaveLength(2);
      }),
    ),
  );
});

describe("the changed files", () => {
  it.live("of a later round are only its own, also when others worked in between", () =>
    withTurns(
      (handBack) => {
        const reads: MadeUpAgent = ({ chatId }) =>
          handBack(chatId, { ...nothing, result: "Read it" }).pipe(Effect.as(said));
        return [reads, reads];
      },
      Effect.fnUntraced(function* (folder) {
        const first = yield* doStep(step(folder));
        expect(first.end.changedFiles).toEqual([]);
        write(folder, "from another step é.txt", "new\n");
        const again = step(folder, { key: "run-1/build/2", chatId: first.handle.chatId });
        const second = yield* doStep(again);
        expect(second.handle.chatId).toBe(first.handle.chatId);
        expect(second.end.changedFiles).toEqual([]);
      }),
    ),
  );
});

describe("a permission", () => {
  // The words come a moment after the request, as with Claude. Beside "Allow" the person must never read the agent's own words as if they were the command.
  it.live.each([
    ["rm old é.txt", undefined, "May I run this command?"],
    ["rm old é.txt", "It is old.", 'May I run this command? It says why: "It is old."'],
    ["", "echo\n harmless", 'May I run this command? It says why: "echo harmless"'],
  ] as const)("shows '%s' as the command, and %s only as a reason", ([what, why, title]) =>
    withTurns(
      () => [({ mayI }) => Effect.as(mayI(what, why), said)],
      Effect.fnUntraced(function* (folder) {
        const runner = yield* StepRunner;
        const handle = yield* runner.startStep(step(folder));
        const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
        expect(request).toMatchObject({ kind: "permission", title, detail: what });
        yield* runner.stopStep(handle);
      }),
    ),
  );
});
