import { describe, expect, it } from "@effect/vitest";

import { filesToChoose } from "./files.ts";

describe("the files that can be ticked", () => {
  it("are what git ignores, and what was chosen before, so that it can be unticked", () => {
    expect(filesToChoose([".env", "notes.txt"], ["old.key", ".env"])).toEqual([
      ".env",
      "notes.txt",
      "old.key",
    ]);
    expect(filesToChoose([".env"], undefined)).toEqual([".env"]);
  });
});
