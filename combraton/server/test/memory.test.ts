import type { WorkView } from "@combraton/drawing/views";
import type { AgentNote, RunEvent } from "@combraton/runner";
import { StepMemory } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import { makeTestPlace, projectId, pushAll, runStateIs, startWork, watchUntil } from "./testkit.ts";

const provided = Effect.provide(NodeServices.layer);
const agentNote = (text: string, change: Partial<AgentNote> = {}): AgentNote => ({
  kind: "decision",
  by: "agent",
  text,
  files: [],
  ...change,
});
const finished: RunEvent = { type: "finished" };
const buildIs =
  (state: string) =>
  ({ runs }: WorkView) =>
    (runs[0]?.steps ?? []).some((step) => step.stepId === "build" && step.state === state);
const textsOf = (server: Handlers) =>
  Effect.map(server.listMemory({ projectId }), ({ memories }) => memories.map(({ text }) => text));
const save = (server: Handlers, text: string, files: readonly string[] = []) =>
  server.saveMemory({ projectId, kind: "decision", text, files, chatId: "chat-9" });

it.live("saves the person's note as confirmed, and marks only what names a changed file", () =>
  Effect.gen(function* () {
    const { project, whileOpen } = yield* makeTestPlace;
    const fs = yield* FileSystem.FileSystem;
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        const { memoryId } = yield* save(server, " Sundays count too ", ["login.ts"]);
        yield* save(server, "Use tabs", ["package-lock.json"]);
        yield* fs.writeFileString(`${project}/login.ts`, "changed, and not committed");
        const { memories } = yield* server.listMemory({ projectId });
        expect(memories).toMatchObject([
          { text: "Use tabs", maybeOutdated: false, changedFiles: [] },
          {
            memoryId,
            kind: "decision",
            text: "Sundays count too",
            by: "person",
            confirmed: true,
            maybeOutdated: true,
            changedFiles: ["login.ts"],
            files: ["login.ts"],
            source: { workId: null, runId: null, stepId: null, chatId: "chat-9" },
            uses: [],
          },
        ]);
        // "Still true": the same note once more, with its files as they are now.
        expect(yield* save(server, "Sundays count too", ["login.ts"])).toEqual({ memoryId });
        const after = yield* server.listMemory({ projectId });
        expect(after.memories.map(({ maybeOutdated }) => maybeOutdated)).toEqual([false, false]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("says what is wrong with a note, and knows no other project", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        expect(yield* Effect.flip(save(server, "  "))).toMatchObject({
          reason: "wrongInput",
          message: "A note needs some text.",
        });
        const elsewhere = { projectId: "project-2", kind: "decision", text: "x" } as const;
        const saved = server.saveMemory({ ...elsewhere, files: [], chatId: null });
        expect((yield* Effect.flip(saved)).reason).toBe("notFound");
        const listed = server.listMemory({ projectId: "project-2" });
        expect((yield* Effect.flip(listed)).reason).toBe("notFound");
        const decided = server.decideMemory({ memoryIds: ["unknown"], keep: true });
        expect(yield* Effect.flip(decided)).toMatchObject({
          reason: "notFound",
          message: "This note is no longer here.",
        });
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("saves the person's note without what nobody can see, and leaves all that they can", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    const unseen = [0xe0144, 0xe0165, 0xe016c].map((sign) => String.fromCodePoint(sign)).join("");
    const seen = "पक्\u200Dषी 👩\u200D💻 ⚠️ 1️⃣ می\u200Cخواهم 葛\u{E0100}\n\nالسلام, a\u00A0b";
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        const { memoryId } = yield* save(server, `Use${unseen} tabs`);
        expect(yield* textsOf(server)).toEqual(["Use tabs"]);
        const change = { projectId, memoryId, files: [] };
        yield* server.changeMemory({ ...change, text: `${seen}${unseen}` });
        expect(yield* textsOf(server)).toEqual([seen]);
        yield* save(server, seen);
        expect(yield* textsOf(server)).toEqual([seen]);
        expect((yield* Effect.flip(save(server, unseen))).message).toBe("A note needs some text.");
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("lets the person change a note, and turn memory off for the agents", () =>
  Effect.gen(function* () {
    const { whileOpen } = yield* makeTestPlace;
    yield* whileOpen(
      Effect.fnUntraced(function* (server) {
        const { memoryId } = yield* save(server, "Use tabs", ["login.ts"]);
        const change = { projectId, memoryId, files: [] };
        const changed = yield* server.changeMemory({ ...change, text: "Use spaces" });
        expect(yield* server.listMemory({ projectId })).toMatchObject({
          isOn: true,
          memories: [{ ...changed, text: "Use spaces", by: "person", confirmed: true, files: [] }],
        });
        const empty = server.changeMemory({ ...change, text: " " });
        expect((yield* Effect.flip(empty)).reason).toBe("wrongInput");
        const gone = server.changeMemory({ ...change, text: "Use both" });
        expect((yield* Effect.flip(gone)).reason).toBe("notFound");

        yield* server.turnMemory({ projectId, on: false });
        expect((yield* server.listMemory({ projectId })).isOn).toBe(false);
        expect(yield* textsOf(server)).toEqual(["Use spaces"]);
        const elsewhere = server.turnMemory({ projectId: "project-2", on: true });
        expect((yield* Effect.flip(elsewhere)).reason).toBe("notFound");
      }),
    );
  }).pipe(Effect.scoped, provided),
);

const notes = [
  agentNote("Keep the old API", { by: "person" }),
  agentNote("UTC only", { files: ["login.ts"] }),
  agentNote("A cache helps", { kind: "finding" }),
  agentNote(" "),
];

it.live("keeps the notes of a step as the agent's, once, also after a new start of the app", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const { workId, runId } = yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const ids = yield* startWork(server);
        const restarted: RunEvent = {
          type: "agentRestarted",
          stepId: "build",
          round: 1,
          chatId: "chat-2",
        };
        yield* pushAll(place, ids.runId, [started("build"), restarted, ended("build", { notes })]);
        yield* watchUntil(server, ids.workId, buildIs("done"));
        const { memories } = yield* server.listMemory({ projectId });
        const source = { ...ids, stepId: "build", chatId: "chat-2" };
        const byCodex = { by: "codex", confirmed: false, source };
        expect(memories).toMatchObject([
          { text: "A cache helps", kind: "finding", ...byCodex },
          { text: "UTC only", files: ["login.ts"], ...byCodex },
          { text: "Keep the old API", ...byCodex },
        ]);
        const idOf = (text: string) =>
          memories.find((memory) => memory.text === text)?.memoryId ?? "";
        yield* server.decideMemory({ memoryIds: [idOf("A cache helps")], keep: false });
        yield* server.decideMemory({ memoryIds: [idOf("UTC only")], keep: true });
        return ids;
      }),
    );
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* pushAll(place, runId, [started("build", 2), ended("build", { notes }, 2), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        expect(yield* textsOf(server)).toEqual(["UTC only", "Keep the old API"]);
        // The receipt and the step show what is kept now, each once.
        const kept = [
          { text: "Keep the old API", by: "codex", confirmed: false },
          { text: "UTC only", by: "codex", confirmed: true },
        ];
        const { decisions } = yield* server.receipt({ runId });
        expect(decisions).toMatchObject(kept);
        expect(decisions).toHaveLength(2);
        const details = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        expect(details.notes).toMatchObject(kept);
        yield* server.decideMemory({
          memoryIds: decisions.map((note) => note.memoryId),
          keep: false,
        });
        expect((yield* server.receipt({ runId })).decisions).toEqual([]);
        // The person changes their mind while the receipt is still open.
        yield* server.decideMemory({
          memoryIds: decisions.map((note) => note.memoryId),
          keep: true,
        });
        expect((yield* server.receipt({ runId })).decisions).toMatchObject([
          { confirmed: true },
          { confirmed: true },
        ]);
      }),
    );
  }).pipe(Effect.scoped, provided),
);

it.live("gives a step what matters, the same again after a start, and shows it word for word", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const step = {
      projectId,
      folder: place.project,
      stepId: "build",
      round: 1,
      goal: "Mend the login",
      brief: "Look at login.ts",
      agent: "codex",
    } as const;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { textFor } = yield* StepMemory;
        const { workId, runId } = yield* startWork(server);
        const none = yield* server.stepDetails({ runId, stepId: "build", round: null });
        expect(none).toMatchObject({ memoryGiven: [], memoryText: "", notSearched: [] });
        const { memoryId } = yield* save(server, "The login is for Sundays too");
        const given = yield* textFor({ ...step, runId });
        expect(given.confirmed).toContain('"The login is for Sundays too"');
        expect(given.others).toBe("");
        yield* server.decideMemory({ memoryIds: [memoryId], keep: false });
        expect(yield* textFor({ ...step, runId })).toEqual(given);
        yield* server.decideMemory({ memoryIds: [memoryId], keep: true });

        yield* pushAll(place, runId, [started("build")]);
        yield* watchUntil(server, workId, buildIs("working"));
        const details = yield* server.stepDetails({ runId, stepId: "build", round: 1 });
        expect(details).toMatchObject({
          memoryGiven: [
            {
              memoryId,
              text: "The login is for Sundays too",
              confirmed: true,
              maybeOutdated: false,
            },
          ],
          memoryText: given.confirmed,
          notSearched: [],
        });
        // An agent that draws names its drawing, which is no run.
        yield* textFor({ ...step, runId: "drawing-1", stepId: "drawing", agent: "claude" });
        const { memories } = yield* server.listMemory({ projectId });
        expect(memories[0]?.uses).toMatchObject([
          { how: "given", by: "codex", workId, stepId: "build", chatId: null },
          { how: "given", by: "claude", workId: null, stepId: "drawing", chatId: null },
        ]);
        expect(yield* textFor({ ...step, runId: "drawing-1", projectId: "project-2" })).toEqual({
          confirmed: "",
          others: "",
        });
      }),
    );
  }).pipe(Effect.scoped, provided),
);
