// A branch and a pull request of a work that grew from a normal chat: its drawing and its first card are
// called like the chat, and that card's line is what was said there. None of it is for others.
import type { FileChange } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { ended, started, workflow } from "./examples.ts";
import {
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  setup,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const chatId = "a normal chat";
const title = "Login fails for Fernandez";
const [build, review] = workflow.steps;
const card = { ...build!, id: "chat", name: title };
const other = { ...build!, name: "Try another way", after: ["chat"] };
const drawn = {
  ...workflow,
  name: `Another way: ${title}`,
  steps: [card, other, review!],
  loops: [],
};
const change: FileChange = { path: "login.ts", how: "changed", patch: "@@ -1 +1 @@\n-old\n+new\n" };

interface Ids {
  readonly workId: string;
  readonly runId: string;
}

/** A run that is over, of a drawing that a chat grew into. The chat got another name since. */
const grown = <A, E, R>(
  test: (server: Handlers, place: TestPlace, ids: Ids) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const point = { chatId };
    place.chats.set(chatId, { agent: "codex", said: "Fernandez is in.", isInProject: true, point });
    place.agents.personSaid.set(chatId, [{ at: "2026-12-25T10:01:00.000Z", text: "Mend it" }]);
    place.agents.chatNames.set(chatId, "Sunday logins");
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({ projectId, setup });
        const from = { kind: "workflow", workflow: drawn } as const;
        const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId });
        const { runId } = yield* server.startRun({ workId, seen: 1 });
        const approved = ended("review", { verdict: "approved" });
        yield* pushAll(place, runId, [started("build"), ended("build"), started("review")]);
        yield* pushAll(place, runId, [approved, { type: "finished" }]);
        yield* watchUntil(server, workId, runStateIs("done"));
        place.branches.branch = { files: [change] };
        yield* test(server, place, { workId, runId });
      }),
    );
  });

it.live("tells the page which names and which line belong to the chat, on both paths", () =>
  grown(
    Effect.fnUntraced(function* (server, place, { workId, runId }) {
      const { hide } = yield* server.toPullRequest({ runId });
      expect(hide.chats).toEqual(expect.arrayContaining([drawn.name, title, "Sunday logins"]));
      expect(hide.chatSteps).toEqual(["chat"]);
      expect(place.branches.words?.trim()).toBe("");

      const how = { stepId: "chat", kind: "branch", note: "", by: null } as const;
      const second = yield* server.branchFrom({ runId, ...how });
      yield* pushAll(place, second.runId, [started("build"), ended("build"), { type: "finished" }]);
      yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
      expect((yield* server.toBranch(second)).hide.chatSteps).toEqual(["chat"]);
    }),
  ),
);

it.live("lets a new path start from the end of the chat, and keeps what was said there", () =>
  grown(
    Effect.fnUntraced(function* (server, _place, { runId }) {
      expect((yield* server.branchPlaces({ runId })).places).toEqual([
        { stepId: "chat", kept: ["chat"] },
        { stepId: "build", kept: ["chat", "build"] },
      ]);
    }),
  ),
);

it.live("says where the changes of the chat are when the run itself changed nothing", () =>
  grown(
    Effect.fnUntraced(function* (server, place, { runId }) {
      place.branches.branch = { files: [] };
      const refused = yield* Effect.flip(server.toBranch({ runId }));
      expect(refused.message).toContain("This path changed no file");
      expect(refused.nextAction).toContain("What the chat changed before is in your project");
    }),
  ),
);
