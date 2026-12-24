import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { rowsOf } from "./rows.ts";

const { workflow } = example;

const drawing = (steps: Readonly<Record<string, readonly string[]>>) => ({
  ...workflow,
  steps: Object.entries(steps).map(([id, after]) => ({
    kind: "check" as const,
    id,
    name: id,
    command: "true",
    after,
  })),
});

describe("rowsOf", () => {
  it("puts each step below everything it waits for", () => {
    const steps = {
      read: [],
      plan: ["read"],
      build: ["plan", "read"],
      look: ["read"],
      end: ["build", "look"],
    };
    expect(rowsOf(drawing(steps))).toEqual([["read"], ["plan", "look"], ["build"], ["end"]]);
  });

  it("does not need the steps in order", () => {
    expect(rowsOf(drawing({ last: ["first"], first: [] }))).toEqual([["first"], ["last"]]);
  });

  it("still shows a drawing with an unknown step or a circle", () => {
    expect(rowsOf(drawing({ start: ["nowhere"], one: ["two"], two: ["one"] }))).toEqual([
      ["start"],
      ["one", "two"],
    ]);
  });

  it("has no rows for a drawing without steps", () => {
    expect(rowsOf(drawing({}))).toEqual([]);
  });
});
