// A page that lost the answer to a question sends it again, with the same id. Here our server and the app's
// real chats meet. Only the agent is made up, and its first answer never ends, so that the second question
// waits behind it.
import { ThreadId } from "@combraton-base/contracts";
import { Chats, ReadyAgents, WorkflowChats } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { agentStep, makePlace } from "./drawingPathsTestkit.ts";
import { withTurns } from "./stepRunnerTestkit.ts";

const layerCodexIsReady = Layer.succeed(ReadyAgents, {
  list: Effect.succeed(["codex"] as const),
  offers: () => Effect.succeed(true),
  worksWith: () => Effect.succeed(null),
  isOfAnother: () => Effect.succeed(false),
  modelsOf: () => Effect.succeed({ models: [], isWhole: false }),
});

/** The app's own chats, in the only project that the app knows in this test. */
const makeRealChats = Effect.gen(function* () {
  const real = yield* WorkflowChats;
  return Layer.mergeAll(
    layerCodexIsReady,
    Layer.succeed(Chats, yield* Chats),
    Layer.succeed(WorkflowChats, {
      ...real,
      begin: (chat) => real.begin({ ...chat, projectId: "project" }),
    }),
  );
});

const workflow = {
  format: "combraton.workflow/1",
  name: "Try it",
  summary: "One agent works.",
  useWhen: "Always.",
  blanks: [],
  steps: [agentStep("build")],
  loops: [],
} as const;

it.live("a question that is sent again while the first one waits is asked once", () =>
  withTurns(
    () => [() => Effect.never],
    Effect.fnUntraced(function* () {
      const { open } = yield* makePlace({}, yield* makeRealChats);
      const threads = yield* ThreadManagement.ThreadManagementService;
      yield* open(({ server }) =>
        Effect.gen(function* () {
          const { workId } = yield* server.createWork({
            projectId: "project-1",
            goal: "Make it good",
            from: { kind: "workflow", workflow },
            chatId: null,
          });
          const ask = (questionId: string, words: string) =>
            server.askWorkflow({ workId, words, by: null, questionId });
          const { chatId } = yield* ask("first", "How is it going?");
          // Twice at once, and once more when both are answered.
          const both = [ask("second", "And now?"), ask("second", "And now?")];
          const answers = yield* Effect.all(both, { concurrency: "unbounded" });
          const wasThere = { chatId, wasThere: true };
          expect([...answers, yield* ask("second", "And now?")]).toEqual([
            { chatId },
            wasThere,
            wasThere,
          ]);

          const { messages, runs } = yield* threads.getThreadRecords(ThreadId.make(chatId), [
            "messages",
            "runs",
          ]);
          const asked = messages.filter(({ role }) => role === "user").map(({ text }) => text);
          expect(asked).toHaveLength(2);
          expect(asked[0]).toContain("How is it going?");
          expect(asked[1]).toBe("And now?");
          expect(runs).toHaveLength(2);
          expect(runs.toSorted((a, b) => a.ordinal - b.ordinal)[1]?.status).toBe("queued");
        }),
      );
    }, Effect.provide(VcsProcess.layer)),
  ).pipe(Effect.scoped),
);
