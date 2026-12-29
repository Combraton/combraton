// A drawing in which one step says nothing yet, and an agent that writes it when the test says so.
import type { Step, Workflow } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { says } from "./drawing-agents.ts";
import { workflow } from "./examples.ts";
import { goal, makeTestPlace, projectId, watchUntil } from "./testkit.ts";

/** The drawing with other words in one of its steps. */
export const change = (from: Workflow, stepId: string, words: Partial<Step>): Workflow => ({
  ...from,
  steps: from.steps.map((step) => (step.id === stepId ? ({ ...step, ...words } as Step) : step)),
});
/** Nobody has said yet what the first step should do. */
export const empty = change(workflow, "build", { brief: "" });
/** What the agent writes there. */
export const brief = "Find the reason and mend it.";
/** The drawing with the words of the agent. */
export const written = change(workflow, "build", { brief });

/** The agent does not draw any more. */
export const isThrough = ({ drawnBy }: WorkView) => drawnBy !== null && !drawnBy.isDrawing;
/** The agent has begun, in a chat of its own. */
export const isAtWork = ({ drawnBy }: WorkView) => drawnBy?.chatId === "chat-1";
/** The press on "Write it for me". */
export const mend = (server: Handlers, workId: string, stepId = "build") =>
  server.askForChange({ workId, words: "", mends: { stepId } });

/** A server with one such drawing, and an agent that answers only when the test says so. */
export const withWriter = <A, E>(
  answer: Workflow,
  work: (of: {
    readonly server: Handlers;
    readonly workId: string;
    readonly save: (basedOn: number, next: Workflow) => ReturnType<Handlers["changeWorkflow"]>;
    readonly now: () => ReturnType<typeof watchUntil>;
    /** Lets the agent answer, and gives what the person sees then. */
    readonly answered: () => ReturnType<typeof watchUntil>;
    readonly asked: readonly { readonly brief?: string | undefined }[];
  }) => Effect.Effect<A, E>,
  drawing = empty,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const mayAnswer = yield* Deferred.make<void>();
    place.agents.answer = () => Effect.as(Deferred.await(mayAnswer), says(JSON.stringify(answer)));
    return yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const from = { kind: "workflow", workflow: drawing } as const;
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId: null });
        return yield* work({
          server,
          workId,
          save: (basedOn, next) =>
            server.changeWorkflow({ workId, basedOn, workflow: next, values: {} }),
          now: () => watchUntil(server, workId, () => true),
          answered: () =>
            Effect.andThen(
              Deferred.succeed(mayAnswer, undefined),
              watchUntil(server, workId, isThrough),
            ),
          asked: place.agents.asked,
        });
      }),
    );
  }).pipe(Effect.scoped);
