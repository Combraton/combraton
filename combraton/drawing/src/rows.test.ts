import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { fixture, fixtures } from "../test/fixtures.ts";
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

  it("keeps the real drawings narrow, and gives the same rows every time", () => {
    for (const [name] of fixtures) {
      const rows = rowsOf(fixture(name));
      expect(Math.max(...rows.map((row) => row.length))).toBeLessThanOrEqual(3);
      expect(rowsOf(fixture(name))).toEqual(rows);
      expect(rows.flat()).toHaveLength(fixture(name).steps.length);
    }
    expect(rowsOf(fixture("sonnet-twoparts"))).toEqual([
      ["read_backend", "read_admin"],
      ["build"],
      ["review", "tests"],
      ["decide"],
    ]);
  });

  it("moves the start of a loop down to where the loop comes back", () => {
    const steps = { read: [], build: [], plan: ["read"], look: ["plan", "build"] };
    const loops = [{ from: "look", backTo: "build", max: 2 }];
    expect(rowsOf(drawing(steps))[0]).toEqual(["read", "build"]);
    expect(rowsOf({ ...drawing(steps), loops })).toEqual([["read"], ["plan", "build"], ["look"]]);
    const full = { ...steps, b: ["read"], c: ["read"] };
    expect(rowsOf({ ...drawing(full), loops })[0]).toEqual(["read", "build"]);
  });

  it("puts a step below the one it comes from", () => {
    const steps = { left: [], right: [], a: ["right"], b: ["left"] };
    expect(rowsOf(drawing(steps))[1]).toEqual(["b", "a"]);
  });

  it("answers for thousands of steps", () => {
    const chain = Array.from({ length: 10_000 }, (_, i) => [`s${i}`, i === 0 ? [] : [`s${i - 1}`]]);
    expect(rowsOf(drawing(Object.fromEntries(chain)))).toHaveLength(10_000);
  });

  it("has no rows for a drawing without steps", () => {
    expect(rowsOf(drawing({}))).toEqual([]);
  });
});
