import { expect, it } from "@effect/vitest";

import { movedWords } from "./moved-words.ts";

it("says the way of a card and where it is, so that no two moves sound the same", () => {
  const right = { x: 24, y: 0 };
  expect(movedWords("“Plan”", right, { x: 24, y: 0 })).toBe(
    "“Plan” moved right. It is 1 step right from its place in the rows.",
  );
  expect(movedWords("“Plan”", right, { x: 48, y: -72 })).toBe(
    "“Plan” moved right. It is 2 steps right and 3 steps up from its place in the rows.",
  );
  expect(movedWords("“Plan”", { x: -24, y: 0 }, { x: 0, y: 0 })).toBe(
    "“Plan” moved left. It is at its place in the rows.",
  );
  expect(movedWords("“Agent”", { x: 0, y: 24 }, { x: -240, y: 9, free: true })).toBe(
    "“Agent” moved down. It is 10 steps left from the middle of the first row.",
  );
});
