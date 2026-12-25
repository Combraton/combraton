import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";

import { keepPlaces, readPlaces } from "./moved-storage.ts";

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

const plan = { x: 12, y: -40 };
const extra = { x: 500, y: 90, free: true } as const;

describe("the places of moved cards", () => {
  it("are kept for each piece of work, without steps that are gone", () => {
    const places = new Map([
      ["plan", plan],
      ["agent", extra],
      ["gone", plan],
    ]);
    keepPlaces("one", places, new Set(["plan", "agent"]));
    keepPlaces("two", new Map([["read", plan]]), new Set(["read"]));
    expect([...readPlaces("one")]).toEqual([
      ["plan", plan],
      ["agent", extra],
    ]);
    expect([...readPlaces("two")]).toEqual([["read", plan]]);
    expect(readPlaces("three").size).toBe(0);
  });

  it("are gone once the cards are tidied", () => {
    keepPlaces("one", new Map([["plan", plan]]), new Set(["plan"]));
    keepPlaces("one", new Map(), new Set(["plan"]));
    expect([...stored.values()]).toEqual(["[]"]);
  });

  it("are remembered for the last 200 pieces of work", () => {
    for (let count = 0; count < 205; count += 1) {
      keepPlaces(`work ${count}`, new Map([["plan", plan]]), new Set(["plan"]));
    }
    expect(readPlaces("work 4").size).toBe(0);
    expect(readPlaces("work 5").size).toBe(1);
  });

  it("are none when what is stored cannot be read, or the browser forbids it", () => {
    for (const damaged of ["{", '{"a":1}', '[{"workId":"one","cards":{"plan":{"x":"far"}}}]']) {
      stored.set("combraton.moved-cards", damaged);
      expect(readPlaces("one").size).toBe(0);
    }
    vi.stubGlobal("localStorage", undefined);
    expect(readPlaces("one").size).toBe(0);
    expect(() => keepPlaces("one", new Map([["plan", plan]]), new Set(["plan"]))).not.toThrow();
  });
});
