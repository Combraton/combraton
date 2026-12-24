import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { runMigrations } from "../persistence/Migrations.ts";

/** A made up home folder with T3 Code's data in it: a real database and a settings file. */
export const makeHome = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "home-" }));
  const userdata = path.join(home, ".t3", "userdata");
  yield* fs.makeDirectory(userdata, { recursive: true });
  const database = path.join(userdata, "statev2.sqlite");
  yield* runMigrations().pipe(Effect.provide(NodeSqliteClient.layer({ filename: database })));
  yield* fs.writeFileString(path.join(userdata, "settings.json"), '{"keep":true}\n');
  return { home, theirs: path.join(home, ".t3"), database };
});

/** Every file and folder under `folder` with its bytes, to prove that nothing changed. */
export const readTree = Effect.fn("combraton.test.readTree")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = (yield* fs.readDirectory(folder, { recursive: true })).toSorted();
  return yield* Effect.forEach(names, (name) =>
    fs
      .stat(path.join(folder, name))
      .pipe(
        Effect.flatMap((info) =>
          info.type === "File"
            ? fs
                .readFile(path.join(folder, name))
                .pipe(Effect.map((bytes) => `${name}:${Buffer.from(bytes).toString("base64")}`))
            : Effect.succeed(name),
        ),
      ),
  );
});
