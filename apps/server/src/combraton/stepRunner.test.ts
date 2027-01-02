import { StepRunner } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import { ThreadId } from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import {
  describeQuestions,
  describeSlot,
  questionBrief,
  slotBriefs,
} from "../../../../combraton/runner/test/slot-suite.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type { MadeUpAgent } from "./agentTestkit.ts";
import { read, write } from "./folderTestkit.ts";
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
  ({ chatId, folder, text, mayI, ask }) => {
    const answer = (value: object) =>
      handBack(chatId, { ...nothing, ...value }).pipe(Effect.as(said));
    const [brief = ""] = [...Object.values(slotBriefs), questionBrief].filter((one) =>
      text.startsWith(one),
    );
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
      case questionBrief:
        return Effect.gen(function* () {
          const options = ["At the front (Recommended)", "At the end"].map((label) => ({
            label,
            description: label,
          }));
          const where = { id: "where", header: "Where", question: "Where should it stand?" };
          const answers = yield* yield* ask({ ...where, options }, "live");
          return yield* answer({ result: `They said: ${Object.values(answers ?? {}).join()}` });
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

const suite = {
  name: "the runner of the app",
  layer: layerStepRunnerWith(obedient),
  makeRepository: makeRunFolder,
};
describeSlot(suite);
describeQuestions(suite);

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

  // Words of the app that would be read as those of the agent, and handed on to the next one.
  it.live.each([
    ["its own words, also from another model", { said: "Here.", model: "other-model" }, "Here."],
    ["nothing when it said nothing", { said: "" }, ""],
  ] as const)("is %s", ([, words, heard]) =>
    withTurns(
      (handBack) => [
        ({ chatId }) => handBack(chatId, { ...nothing, result: "Built it" }).pipe(Effect.as(words)),
      ],
      Effect.fnUntraced(function* (folder) {
        const { end } = yield* doStep(step(folder));
        expect(end).toMatchObject({ outcome: "done", result: "Built it", said: heard });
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

// The run looks at the length before (`too-long.ts` of the runner), and must count as the app does here.
describe("the longest message", () => {
  it.live("reaches the agent whole, and one letter more is refused before anything starts", () =>
    withTurns(
      (handBack) => [
        ({ chatId }) => handBack(chatId, { ...nothing, result: "Built it" }).pipe(Effect.as(said)),
      ],
      Effect.fnUntraced(function* (folder, texts) {
        const { startStep } = yield* StepRunner;
        const longest = "w".repeat(120_000);
        const refused = yield* Effect.flip(
          startStep(step(folder, { key: "run-1/long/1", brief: `${longest}w` })),
        );
        expect(refused).toMatchObject({ message: "The agent could not be started." });
        const { end } = yield* doStep(step(folder, { brief: longest }));
        expect(end).toMatchObject({ outcome: "done", result: "Built it" });
        // The app adds how to hand the result back, and does not count that.
        expect(texts.map((text) => text.startsWith(longest))).toEqual([true]);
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

describe("a copy of a chat", () => {
  const saidIn = Effect.fnUntraced(function* (chatId: string) {
    const threads = yield* ThreadManagement.ThreadManagementService;
    const { visibleTurnItems } = yield* threads.getThreadProjection(ThreadId.make(chatId));
    return visibleTurnItems.flatMap(({ item }) =>
      item.type === "assistant_message" ? [item.text] : [],
    );
  });

  it.live("holds what was said up to the point, also when the chat went on since", () =>
    withTurns(
      (handBack) =>
        ["Round one.", "Round two."].map(
          (words): MadeUpAgent =>
            ({ chatId }) =>
              handBack(chatId, { ...nothing, result: words }).pipe(Effect.as({ said: words })),
        ),
      Effect.fnUntraced(function* (folder) {
        const runner = yield* StepRunner;
        const { chatId } = (yield* doStep(step(folder))).handle;
        const point = yield* runner.savePoint({ chatId });
        yield* doStep(step(folder, { key: "run-1/build/2", chatId }));

        const early = yield* runner.branchFrom(point, folder, "run-2/build/1");
        expect(yield* saidIn(early.chatId)).toEqual(["Round one."]);
        // An event that was saved before a point named its turn.
        const late = yield* runner.branchFrom({ chatId }, folder, "run-3/build/1");
        expect(yield* saidIn(late.chatId)).toEqual(["Round one.", "Round two."]);
      }),
    ),
  );
});

describe("a permission", () => {
  // The words come a moment after the request, as with Claude. Beside "Allow" the person must never read the agent's own words as if they were the command.
  it.live.each([
    ["rm old é.txt", undefined, "May I run this command?"],
    ["rm old é.txt", "It is old.", "May I run this command? It says why: “It is old.”"],
    ["", "echo\n harmless", "May I run this command? It says why: “echo harmless”"],
    ["rm a.txt", 'To "tidy”. “ls', "May I run this command? It says why: “To 'tidy'. 'ls”"],
    // Claude Code gives this one with nearly every command.
    ["npm test", "This command requires approval", "May I run this command?"],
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

  const wholeCommand = { command: "ls", folder: "/a", hasReason: false };
  const more = { additionalPermissions: { network: { enabled: true } } };
  it.live.each([
    ["the text shows all of it", "ls\ncwd /a", {}, { wholeCommand }],
    ["none of it was cut", "ls\ncwd", {}, {}],
    ["it asks for no more", "ls\ncwd /a", more, { mayAlso: ["use the network"] }],
    [
      "it asks for no more, which our panel does not say twice",
      "ls\ncwd /a\n\nIf you allow this, the agent may also:\n- use the network",
      more,
      { mayAlso: ["use the network"], detail: "ls\ncwd /a" },
    ],
  ] as const)("is known as a whole only when %s", ([, what, more, known]) =>
    withTurns(
      () => [
        ({ mayI }) => Effect.as(mayI(what, "Look", { command: "ls", cwd: "/a", ...more }), said),
      ],
      Effect.fnUntraced(function* (folder) {
        const runner = yield* StepRunner;
        const handle = yield* runner.startStep(step(folder));
        const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
        const title = "May I run this command? It says why: “Look”";
        const about = { kind: "permission", requestId: expect.any(String), title, detail: what };
        expect(request).toEqual({ ...about, ...known });
        yield* runner.stopStep(handle);
      }),
    ),
  );
});
