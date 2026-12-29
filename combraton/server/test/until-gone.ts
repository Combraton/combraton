// A folder that the app deletes by itself while a test waits for it.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schedule from "effect/Schedule";

/**
 * Waits until nothing is at `path` any more. Windows answers "not permitted" while it deletes a
 * folder, and that means it is still there.
 */
export const untilGone = Effect.fnUntraced(function* (path: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.exists(path).pipe(
    Effect.catchReason("PlatformError", "PermissionDenied", () => Effect.succeed(true)),
    Effect.repeat({ until: (isThere) => !isThere, schedule: Schedule.spaced("20 millis") }),
    Effect.timeoutOrElse({
      duration: "10 seconds",
      orElse: () => Effect.die(new Error(`Still there after 10 seconds: ${path}`)),
    }),
  );
});
