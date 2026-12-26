import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { workflow } from "./examples.ts";
import { goal, makeTestPlace, watchUntil } from "./testkit.ts";
import { ask, drawnWith, good, rowOf, says, wrong } from "./drawing-agents.ts";

describe("an agent that draws", () => {
  it.live("draws in a chat of its own, in a copy of the project, and only reads", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* drawnWith(place, says(good));
      expect(work).toMatchObject({
        state: "draft",
        goal,
        title: "Mend the login",
        origin: { kind: "agent", agent: "claude" },
        workflow,
        problems: [],
        canRun: true,
        sentBack: 0,
        lastChange: null,
        drawnBy: {
          agent: "claude",
          isDrawing: false,
          chatId: "chat-1",
          startedAt: expect.stringMatching(/^\d{4}-/),
        },
      });
      expect(place.agents.asked).toMatchObject([
        { kind: "agent", files: "reads", agent: "claude", model: "claude-haiku-5-5" },
      ]);
      const [asked] = place.agents.asked;
      expect(asked?.folder).not.toBe(place.project);
      expect(asked?.title).toBe("Drawing: The login fails on Sundays.");
      expect(asked?.brief).toContain(`The goal\n${goal}`);
      expect(asked?.brief).toContain("Agents you may use: claude, codex.");
      expect(asked?.brief).toContain(
        "Models of claude: claude-haiku-5-5\nModels of codex: gpt-6-luna",
      );
      expect(asked?.brief).toContain("Save no note in the memory of the project");
      expect(yield* place.whileOpen(rowOf)).toMatchObject({
        chats: [
          {
            stepId: null,
            name: "The drawing",
            chatId: "chat-1",
            state: "done",
            endedAt: expect.stringMatching(/^\d{4}-/),
          },
        ],
      });
    }).pipe(Effect.scoped),
  );

  it.live("shows the work at once, with who draws", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          const work = yield* watchUntil(server, workId, () => true);
          expect(work).toMatchObject({ state: "drawing", workflow: null, canRun: false });
          expect(work.drawnBy).toMatchObject({ agent: "claude", isDrawing: true });
          expect(yield* rowOf(server)).toMatchObject({
            title: goal,
            state: "drawing",
            now: "Claude Code is drawing.",
          });
          const refused = [
            server.startRun({ workId, seen: 1 }),
            server.askForChange({ workId, words: "More" }),
            server.changeWorkflow({ workId, basedOn: 1, workflow, values: {} }),
          ];
          for (const call of refused) {
            expect(yield* Effect.flip(call)).toMatchObject({
              reason: "notNow",
              message: "An agent is drawing this right now.",
            });
          }
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("may give itself work, also when it seems not to be ready", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.ready = ["codex"];
      yield* drawnWith(place, says(good));
      const brief = place.agents.asked[0]?.brief;
      expect(brief).toContain("Agents you may use: claude, codex.");
      expect(brief).toContain("Models of claude: claude-haiku-5-5\n");
    }).pipe(Effect.scoped),
  );

  it.live("finds the drawing between other words", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const said = `Here is your drawing:\n\n\`\`\`json\n${good}\n\`\`\`\n\nHave {fun}!`;
      expect(yield* drawnWith(place, says(said))).toMatchObject({ workflow, sentBack: 0 });
    }).pipe(Effect.scoped),
  );

  it.live("takes a drawing also from an agent that forgot to hand back its result", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      expect(yield* drawnWith(place, { said: good })).toMatchObject({ workflow, sentBack: 0 });
    }).pipe(Effect.scoped),
  );

  it.live("takes a drawing also from the result", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* drawnWith(place, { said: "Done.", result: good });
      expect(work).toMatchObject({ workflow, sentBack: 0 });
    }).pipe(Effect.scoped),
  );

  it.live("gets its mistakes back once, in the same chat", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* drawnWith(place, says(wrong), says(good));
      expect(work).toMatchObject({ state: "draft", workflow, canRun: true, sentBack: 1 });
      const [first, second] = place.agents.asked;
      expect(second?.chatId).toBe("chat-1");
      expect(second?.folder).toBe(first?.folder);
      expect(second?.key).not.toBe(first?.key);
      expect(second?.brief).toContain('- Rule 9, step "build": ');
      expect(second?.brief).toContain("- Rule 14: The drawing has no summary.");
    }).pipe(Effect.scoped),
  );

  it.live("is not asked a fourth time: the person sees what is wrong, and Run is off", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* drawnWith(place, says(wrong), says(wrong), says(wrong), says(good));
      expect(place.agents.asked).toHaveLength(3);
      expect(work).toMatchObject({ state: "draft", sentBack: 2, canRun: false });
      expect(work.workflow?.steps).toHaveLength(1);
      expect(work.problems).toContainEqual(
        expect.objectContaining({ rule: 9, stepId: "build", level: "mustFix" }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("may run when only the words are not easy to read", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const wordy = says(JSON.stringify({ ...workflow, summary: "word ".repeat(41) }));
      const work = yield* drawnWith(place, wordy, wordy, wordy);
      expect(work).toMatchObject({ state: "draft", sentBack: 2, canRun: true });
      expect(work.problems).toMatchObject([{ rule: 14, level: "look" }]);
    }).pipe(Effect.scoped),
  );

  it.live("keeps a drawing that can run when the next one is worse", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const wordy = says(JSON.stringify({ ...workflow, summary: "word ".repeat(41) }));
      const work = yield* drawnWith(place, wordy, says(wrong), says(wrong));
      expect(work).toMatchObject({ sentBack: 2, canRun: true });
      expect(work.workflow?.steps).toHaveLength(workflow.steps.length);
    }).pipe(Effect.scoped),
  );

  it.live("keeps the last drawing when a later answer holds none", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const work = yield* drawnWith(place, says(wrong), says("I give up."), says(""));
      expect(work.workflow?.steps).toHaveLength(1);
      expect(work.canRun).toBe(false);
    }).pipe(Effect.scoped),
  );

  it.live("says so when no answer held a drawing", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const nothing = says("I cannot do this.");
      const work = yield* drawnWith(place, nothing, nothing, nothing);
      expect(work).toMatchObject({ state: "couldNotDraw", workflow: null, canRun: false });
      expect(work.problems.map(({ text }) => text)).toEqual([
        "Claude Code tried 3 times, but its drawing does not work. There is no drawing in this text. Say it in other words.",
      ]);
      expect(yield* place.whileOpen(rowOf)).toMatchObject({
        now: "Claude Code tried 3 times, but its drawing does not work. There is no drawing in this text.",
      });
    }).pipe(Effect.scoped),
  );
});
