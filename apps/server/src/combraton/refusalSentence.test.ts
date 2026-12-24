import { T3DataFolderRefusedError } from "@combraton-base/shared/devHome";
import * as Cause from "effect/Cause";
import { assert, it } from "vite-plus/test";

import { refusalSentence } from "./refusalSentence.ts";

const refused = new T3DataFolderRefusedError({ folder: "/home/someone/.t3" });

it("gives the sentence alone only when the refused folder is the only failure", () => {
  assert.strictEqual(refusalSentence(Cause.fail(refused)), refused.message);
  // Stopping the rest of the command is not a second fault.
  assert.strictEqual(
    refusalSentence(Cause.combine(Cause.fail(refused), Cause.interrupt())),
    refused.message,
  );
  for (const other of [Cause.die(new Error("broken")), Cause.fail(new Error("broken too"))]) {
    assert.isUndefined(refusalSentence(Cause.combine(Cause.fail(refused), other)));
  }
  assert.isUndefined(refusalSentence(Cause.fail(new Error("something else"))));
});
