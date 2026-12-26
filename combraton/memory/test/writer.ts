// A process of its own that writes to a memory: two of them at once, or one that crashes.
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ProjectMemory } from "../src/index.ts";
import { layerMemory, note } from "./support.ts";

const [database = "", folder = "", name = "", id = ""] = process.argv.slice(2);

const write = Effect.gen(function* () {
  const memory = yield* ProjectMemory;
  const sql = yield* SqlClient.SqlClient;
  if (name === "crash") {
    yield* sql`CREATE TEMP TRIGGER crash BEFORE INSERT ON main.memory_files
      WHEN NEW.path = 'b.ts' BEGIN SELECT end_this_process(); END`;
  }
  const project = { id: "project-1", folder };
  if (name === "crash in a change") {
    // The new text is written by then, and the old note is not dropped yet.
    yield* sql`CREATE TEMP TRIGGER crash BEFORE UPDATE OF dropped_at ON main.memories
      WHEN NEW.dropped_at IS NOT NULL BEGIN SELECT end_this_process(); END`;
    yield* memory.change({ project, id, text: "Use Stripe", files: ["b.ts"] });
  }
  for (let number = 0; number < 100; number++) {
    const notes = [
      note(`Same ${number}`, { files: ["a.ts"] }),
      note(`${name} ${number}`, { files: ["b.ts"] }),
    ];
    yield* memory.save({ project, notes });
    // SQLite keeps no queue: without a pause one of two writers can wait for all of the other.
    yield* Effect.sleep("2 millis");
  }
});

await Effect.runPromise(Effect.scoped(write.pipe(Effect.provide(layerMemory(database)))));
