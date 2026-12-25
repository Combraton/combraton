import { expect, it } from "@effect/vitest";

import { saysOnlyDoing } from "../src/only-doing.ts";
import { asking } from "./examples.ts";

it("does not look at a work again for each thing that its agent does", () => {
  const [run] = asking.runs;
  const [step] = run?.steps ?? [];
  if (!run || !step) throw new Error("The example has no step.");
  const update = (more: object) =>
    ({ type: "step", runId: run.runId, step: { ...step, ...more } }) as const;
  expect(saysOnlyDoing(asking, update({ doing: "Editing login.ts" }))).toBe(true);
  expect(saysOnlyDoing(asking, update({ doing: "Editing login.ts", state: "failed" }))).toBe(false);
  expect(saysOnlyDoing(null, update({ doing: "Editing login.ts" }))).toBe(false);
  expect(saysOnlyDoing(asking, { type: "whole", work: asking })).toBe(false);
});
