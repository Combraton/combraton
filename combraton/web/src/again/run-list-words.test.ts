import { expect, it } from "vite-plus/test";

import { startedWords } from "./run-list-words.ts";

it("says from which step of which run the person started one", () => {
  const from = { runId: "run-2", number: 2, stepId: "write" };
  expect(startedWords({ from: { ...from, stepName: "Write the page" } })).toBe(
    "Started by you, from “Write the page” of run 2",
  );
  // An older server does not say the name, and a step can have none.
  expect(startedWords({ from })).toBe("Started by you, from a step of run 2");
  expect(startedWords({ from: { ...from, stepName: " " } })).toBe(
    "Started by you, from a step of run 2",
  );
  expect(startedWords({})).toBeNull();
});
