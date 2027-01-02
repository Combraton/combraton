import type { StepDetails } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { linesOf, liveWords, shownOutput } from "./output-lines.ts";

const lines = (count: number) => Array.from({ length: count }, (_, at) => `✓ test ${at + 1}`);
const ended = (
  all: readonly string[],
  { exitCode = 1, isCut = false }: { exitCode?: number | null; isCut?: boolean } = {},
): NonNullable<StepDetails["command"]> => ({
  command: "npm test",
  exitCode,
  output: `${all.join("\n")}\n`,
  lastLines: { text: all.slice(-200).join("\n"), isCut },
});

describe("the lines of an ended command", () => {
  it("begin right before the failing one, and say how much is left out", () => {
    const all = [...lines(49), "✗ restart", "  expected 1", "  received 2", "1 failed"];
    const shown = shownOutput(ended(all), false);
    expect(shown.lines).toEqual(all.slice(48));
    expect(shown.failingAt).toBe(1);
    expect(shown).toMatchObject({ words: "The last 5 of 53 lines", hasMore: true });
  });

  it("are the last ones where none is marked, and all of them where there are few", () => {
    const many = shownOutput(ended(lines(58)), false);
    expect(many.lines).toEqual(lines(58).slice(38));
    expect(many).toMatchObject({ words: "The last 20 of 58 lines", failingAt: null });
    expect(shownOutput(ended(lines(12)), false)).toMatchObject({
      words: "12 lines",
      hasMore: false,
    });
    expect(shownOutput(ended(["done"]), false).words).toBe("1 line");
  });

  it("mark no line of a command that passed", () => {
    const all = ["FAILED before, and mended", "ok"];
    expect(shownOutput(ended(all, { exitCode: 0 }), false).failingAt).toBeNull();
  });

  it("count nothing that was not saved, and lead to a failing line further up", () => {
    const command = ended(["✗ the first", ...lines(300)], { isCut: true });
    const shown = shownOutput(command, false);
    expect(shown).toMatchObject({ words: "The last 20 lines", hasMore: true, failsAbove: true });
    const all = shownOutput(command, true);
    expect(all).toMatchObject({ words: "301 lines were saved", failingAt: 0, hasMore: false });
  });

  it("say no number where an older app does not tell whether anything is missing", () => {
    const { lastLines: _none, ...older } = ended(lines(5));
    expect(shownOutput(older, false).words).toBeNull();
    expect(shownOutput(older, true).words).toBeNull();
  });

  it("hold no key, not at first and not when all are shown", () => {
    const key = `sk-ant-${"a1B2".repeat(12)}`;
    const command = ended([`KEY=${key}`, ...lines(300)], { isCut: true });
    const { lastLines: _none, ...older } = command;
    for (const one of [command, older]) {
      for (const isAll of [false, true]) {
        expect(shownOutput(one, isAll).lines.join("\n")).not.toContain(key);
      }
    }
  });

  it("are none for a command that printed nothing", () => {
    expect(shownOutput(ended([]), false)).toMatchObject({ lines: [], words: null, hasMore: false });
    expect(linesOf("\n\n")).toEqual([]);
  });
});

it("says of a command at work that lines are missing only when they are", () => {
  expect(liveWords({ text: "one\ntwo", isCut: false })).toBe("2 lines");
  expect(liveWords({ text: lines(200).join("\n"), isCut: true })).toBe("The last 200 lines");
});
