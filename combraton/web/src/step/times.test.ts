import { describe, expect, it } from "@effect/vitest";

import { minute, runAt, step, work } from "../../examples/story.ts";
import { spentWords } from "../bars/run-words.ts";
import { timelineOf } from "./timeline.ts";
import { duration, momentOf, tookBetween } from "./times.ts";

describe("how long something took", () => {
  it("is said in the two largest parts", () => {
    expect(duration(12_400)).toBe("12s");
    expect(duration(180_000)).toBe("3m");
    expect(duration(185_000)).toBe("3m 5s");
    expect(duration(3_840_000)).toBe("1h 4m");
  });

  it("is not known where a saved time is empty or broken", () => {
    expect(tookBetween(minute(1), minute(4))).toBe(180_000);
    expect(tookBetween(minute(1), Date.parse(minute(2)))).toBe(60_000);
    for (const broken of [null, undefined, "", "2026-12-24T10:-4:00.000Z"]) {
      expect(momentOf(broken)).toBeNull();
      expect(tookBetween(broken, minute(4))).toBeNull();
      expect(tookBetween(minute(1), broken)).toBeNull();
    }
  });

  it("is never less than nothing, when two clocks differ", () => {
    expect(tookBetween(minute(4), minute(1))).toBe(0);
  });
});

describe("a step with a broken time", () => {
  it("leaves its time out of the sum, which then says at least", () => {
    const steps = [
      step("read", "done", { startedAt: minute(0), endedAt: minute(3) }),
      step("errors", "done", { startedAt: "nothing", endedAt: minute(7) }),
      step("plan", "waiting"),
    ];
    const words = spentWords(runAt("", steps), Date.parse(minute(9)));
    expect(words).toMatch(/^At least 3m of agent time/);
    expect(words).not.toContain("NaN");
  });

  it("has no line in the list of all steps, and the run still has its length", () => {
    const run = runAt("", [step("errors", "done", { startedAt: "", endedAt: "" })], {
      startedAt: "nothing",
      endedAt: "nothing",
    });
    const { rows, whole } = timelineOf(work("one", { runs: [run] }), run, Date.parse(minute(30)));
    expect(rows.find(({ stepId }) => stepId === "errors")?.span).toBeNull();
    expect(whole).toEqual({ from: Date.parse(minute(0)), to: Date.parse(minute(3)) });
  });
});
