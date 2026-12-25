// An agent may delete only an empty project. The app itself sees only the chats in it.
import { OrchestratorMcpFailure } from "@combraton-base/contracts";
import { ProjectContents } from "@combraton/server";
import * as Effect from "effect/Effect";

export { ProjectContents };

/** What an agent reads that wants to delete a project with something in it. */
export const notEmpty =
  "The project is not empty, so only the user can delete it, in the project's settings.";

/** Refuses a project with something of ours in it, see `ProjectContents`, and one of which we cannot tell. */
export const checkHoldsNothing = Effect.fn("combraton.checkHoldsNothing")(function* (
  projectId: string,
) {
  const hasAny = yield* (yield* ProjectContents).hasAny(projectId).pipe(
    Effect.catch((cause) =>
      Effect.logWarning("Combraton could not see what is in a project", { cause }).pipe(
        Effect.andThen(
          Effect.fail(
            new OrchestratorMcpFailure({
              code: "orchestration_error",
              message:
                "Combraton could not see whether the project is empty, so it was not deleted.",
            }),
          ),
        ),
      ),
    ),
  );
  if (hasAny)
    return yield* new OrchestratorMcpFailure({ code: "invalid_request", message: notEmpty });
});
