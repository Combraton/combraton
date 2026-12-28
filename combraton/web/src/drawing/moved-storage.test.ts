import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";

import { keepPlaces, placesKey, readPlaces } from "./moved-storage.ts";
import { nowhere, type Places } from "./moved.ts";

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
const keep = (workId: string, after: Places, before: Places = nowhere) =>
  keepPlaces(workId, { before, after });

describe("the places of moved cards", () => {
  it("are found under the name that an older app gave them, in the draft and on the first path", () => {
    stored.set(
      "combraton.moved-cards",
      '[{"workId":"one","cards":{"plan":{"x":12,"y":-40},"agent":{"x":500,"y":90,"free":true}}}]',
    );
    const places = new Map([
      ["plan", plan],
      ["agent", extra],
    ]);
    expect(readPlaces(placesKey("one", undefined))).toEqual(places);
    expect(readPlaces(placesKey("one", "first"))).toEqual(places);
    expect(readPlaces(placesKey("one", "second")).size).toBe(0);
  });

  it("are others on a new path, and each says whether it was let go in a run", () => {
    const inRun = new Map([["plan", { ...plan, inRun: true } as const]]);
    keep(placesKey("one", "first"), new Map([["plan", plan]]));
    keep(placesKey("one", "second"), inRun);
    expect([...readPlaces("one")]).toEqual([["plan", plan]]);
    expect(readPlaces(placesKey("one", "second"))).toEqual(inRun);
  });

  it("are kept for each piece of work", () => {
    const places = new Map([
      ["plan", plan],
      ["agent", extra],
    ]);
    keep("one", places);
    keep("two", new Map([["read", plan]]));
    expect(readPlaces("one")).toEqual(places);
    expect([...readPlaces("two")]).toEqual([["read", plan]]);
    expect(readPlaces("three").size).toBe(0);
  });

  it("are gone once the cards are tidied", () => {
    const places = new Map([["plan", plan]]);
    keep("one", places);
    keep("one", nowhere, places);
    expect([...stored.values()]).toEqual(["[]"]);
  });

  it("that another window changed stay as they are there", () => {
    const first = new Map([["plan", plan]]);
    keep("one", first);
    keep("one", new Map([["tests", extra]]));
    expect(readPlaces("one")).toEqual(new Map([...first, ["tests", extra]]));
    keep("one", nowhere, first);
    expect([...readPlaces("one")]).toEqual([["tests", extra]]);
  });

  it("are remembered for the last 200 pieces of work", () => {
    for (let count = 0; count < 205; count += 1) keep(`work ${count}`, new Map([["plan", plan]]));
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
    expect(() => keep("one", new Map([["plan", plan]]))).not.toThrow();
  });
});
