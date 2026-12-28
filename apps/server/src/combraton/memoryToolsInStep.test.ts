// The two tools in the chat of a step of a run. Our own records say which step it is.
import type { ChatPlace } from "@combraton/server";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { codex, inChat, makeTools, copiedChat, ownChat } from "./memoryToolsTestkit.ts";

const claude = inChat("project-1", "claudeAgent");
const first = { workId: "work-1", runId: "run-1", stepId: "build", round: 2 };
const at = (isAtWork: boolean, step = first): ChatPlace => ({
  step: { ...step, isAtWork },
  otherPaths: [],
  unsureSteps: [],
  settledRuns: [],
  wordsNow: () => Effect.succeed(new Map()),
});
const rule = { kind: "decision", text: "GST is always rounded down" } as const;
const inApp = Effect.provide(NodeServices.layer);

it.live("a note in the chat of a step at work is not kept, and the agent hears where it goes", () =>
  Effect.gen(function* () {
    const places = new Map([[codex, at(true)]]);
    const { call, memory, project } = yield* makeTools({ places });
    yield* call("memory_note", { kind: "finding", text: "The tax file is generated" }, claude);
    const [known] = yield* memory.list({ project });
    const actedOn = [known?.memory.id ?? ""];
    expect(yield* call("memory_note", { ...rule, actedOn })).toEqual({
      saved:
        'Not saved here: hand it back at the end of your step, under "notes". Only then is it kept.',
    });
    // What it acted on is still kept, because the end of a step does not say that.
    expect(yield* memory.list({ project })).toMatchObject([
      {
        memory: { text: "The tax file is generated" },
        uses: [{ how: "actedOn", by: "codex", ...first, chatId: codex }],
      },
    ]);
  }).pipe(Effect.scoped, inApp),
);

it.live("what the person has noted in the chat of a step that is over is kept with its run", () =>
  Effect.gen(function* () {
    const places = new Map([[codex, at(false)]]);
    const { call, memory, project } = yield* makeTools({ places });
    yield* call("memory_note", rule);
    const { round: _, ...place } = first;
    expect(yield* memory.list({ project })).toMatchObject([
      { memory: { ...rule, source: { ...place, chatId: codex } } },
    ]);
  }).pipe(Effect.scoped, inApp),
);

it.live("a step that looks something up is told nothing of the files of the other path", () =>
  Effect.gen(function* () {
    const second = { ...first, runId: "run-2", round: 1 };
    const otherPaths = [{ runId: "run-1", taken: { steps: [], before: "" } }];
    const places = new Map([
      [codex, at(false)],
      [claude, { ...at(true, second), otherPaths }],
    ]);
    const { call, memory, project } = yield* makeTools({ places });
    yield* call("memory_note", rule);
    const question = { question: "How is GST rounded?" };
    expect(yield* call("memory_ask", question, claude)).toEqual({
      known: "Nothing that fits is in the memory of this project.",
    });
    const [entry] = yield* memory.list({ project });
    yield* memory.confirm({ ids: [entry?.memory.id ?? ""] });
    expect(yield* call("memory_ask", question, claude)).toEqual({
      known: expect.stringContaining(rule.text),
    });
    expect(yield* memory.list({ project })).toMatchObject([
      { uses: [{ how: "lookedUp", by: "claude", ...second, chatId: claude }] },
    ]);
  }).pipe(Effect.scoped, inApp),
);

it.live(
  "a decision of a step that had another goal for one try is found by no agent before a yes",
  () =>
    Effect.gen(function* () {
      const { runId, stepId } = first;
      const places = new Map([
        [codex, at(false)],
        [claude, { ...at(true, { ...first, runId: "run-2" }), unsureSteps: [{ runId, stepId }] }],
      ]);
      const { call, memory, project } = yield* makeTools({ places });
      yield* call("memory_note", rule);
      const question = { question: "How is GST rounded?" };
      expect(yield* call("memory_ask", question, claude)).toEqual({
        known: "Nothing that fits is in the memory of this project.",
      });
      const [entry] = yield* memory.list({ project });
      yield* memory.confirm({ ids: [entry?.memory.id ?? ""] });
      expect(yield* call("memory_ask", question, claude)).toEqual({
        known: expect.stringContaining(rule.text),
      });
    }).pipe(Effect.scoped, inApp),
);

it.live("a normal chat that notes the same decision takes it over from a step for one try", () =>
  Effect.gen(function* () {
    const unsureSteps = [{ runId: first.runId, stepId: first.stepId }];
    const normal: ChatPlace = { ...at(false), step: null, unsureSteps };
    const places = new Map([
      [codex, { ...at(false), unsureSteps }],
      [claude, normal],
    ]);
    const { call, memory, project } = yield* makeTools({ places });
    yield* call("memory_note", rule);
    const question = { question: "How is GST rounded?" };
    yield* call("memory_note", rule, claude);
    expect(yield* call("memory_ask", question, claude)).toEqual({
      known: expect.stringContaining(rule.text),
    });
    // The step for one try takes nothing back when it notes the same again.
    yield* call("memory_note", rule);
    expect(yield* memory.list({ project })).toMatchObject([
      { memory: { by: "claude", confirmed: false, source: { runId: null, chatId: claude } } },
    ]);
  }).pipe(Effect.scoped, inApp),
);

it.live("the person's words are older words only from a run that is settled", () =>
  Effect.gen(function* () {
    const quote = "Never round GST up.";
    const words = new Map([["run-1", { text: quote, at: "2026-12-25T10:00:00.000Z" }]]);
    const settled = {
      ...at(true),
      settledRuns: ["run-1"],
      wordsNow: () => Effect.succeed(words),
    };
    const places = new Map([
      [codex, at(true)],
      [claude, settled],
    ]);
    const { call, memory, project } = yield* makeTools({ places });
    const source = { workId: "work-1", runId: "run-1", stepId: "read", chatId: null };
    yield* memory.save({ project, notes: [{ ...rule, by: "codex", files: [], source, quote }] });
    const question = { question: "How is GST rounded?" };
    const [own, other] = [
      yield* call("memory_ask", question),
      yield* call("memory_ask", question, claude),
    ];
    expect(own).toEqual({ known: expect.stringMatching(/not confirmed: "GST is always/) });
    expect(other).toEqual({ known: expect.stringMatching(/by the person on .*"Never round GST/) });
  }).pipe(Effect.scoped, inApp),
);

it.live("an agent that draws looks notes up, but only a step and the person's chats keep one", () =>
  Effect.gen(function* () {
    const drawing = ownChat("project-1", "claudeAgent");
    const step = ownChat("project-1", "codex");
    const talkedIn = ownChat("project-1", "gemini");
    const { call, memory, project } = yield* makeTools({
      places: new Map([[step, at(false)]]),
      withPerson: new Set([talkedIn]),
    });
    for (const chat of [drawing, copiedChat("project-1", "claudeAgent")]) {
      expect(yield* call("memory_note", rule, chat)).toEqual({
        saved:
          "Not saved: an agent that draws keeps no notes, because the steps of the drawing do that.",
      });
    }
    expect(yield* memory.list({ project })).toEqual([]);

    yield* call("memory_note", rule, step);
    yield* call("memory_note", { kind: "finding", text: "The till rounds too" }, talkedIn);
    const kept = yield* memory.list({ project });
    expect(kept.map((entry) => entry.memory.source.chatId).toSorted()).toEqual([step, talkedIn]);
    expect(yield* call("memory_ask", { question: "How is GST rounded?" }, drawing)).toEqual({
      known: expect.stringContaining(rule.text),
    });
  }).pipe(Effect.scoped, inApp),
);
