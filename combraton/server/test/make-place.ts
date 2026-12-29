// Where the server of a test works.
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** A project folder with a lock file and a secret, and a database file beside it. */
export const makePlace = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const place = yield* fs.makeTempDirectoryScoped({ prefix: "a server é " });
  const project = path.join(place, "my project");
  yield* fs.makeDirectory(path.join(project, ".git"), { recursive: true });
  const files = { "package-lock.json": "{}", "login.ts": "old", ".gitignore": ".env", ".env": "x" };
  for (const [name, text] of Object.entries(files)) {
    yield* fs.writeFileString(path.join(project, name), text);
  }
  return { project, database: path.join(place, "combraton.sqlite") };
});
