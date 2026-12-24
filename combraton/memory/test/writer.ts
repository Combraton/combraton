// A process of its own that writes to a memory: two of them at once, or one that crashes.
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, note } from "./support.ts";

const [database = "", folder = "", name = ""] = process.argv.slice(2);

const write = Effect.gen(function* () {
  const memory = yield* ProjectMemory;
  const sql = yield* SqlClient.SqlClient;
  if (name === "crash") {
    yield* sql`CREATE TEMP TRIGGER crash BEFORE INSERT ON main.memory_files
      WHEN NEW.path = 'b.ts' BEGIN SELECT end_this_process(); END`;
  }
  const project = { id: "project-1", folder };
  for (let number = 0; number < 100; number++) {
    const notes = [
      note(`Same ${number}`, { files: ["a.ts"] }),
      note(`${name} ${number}`, { files: ["b.ts"] }),
    ];
    yield* memory.save({ project, notes });
  }
});

await Effect.runPromise(Effect.scoped(write.pipe(Effect.provide(layerMemory(database)))));
