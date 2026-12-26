import { expect, it } from "@effect/vitest";

import { moveKey } from "./move-keys.ts";

const alt = { metaKey: false, ctrlKey: false, altKey: true };

it("moves a card with Alt and an arrow, and with nothing else", () => {
  expect(moveKey({ ...alt, key: "ArrowLeft" })).toEqual({ x: -24, y: 0 });
  expect(moveKey({ ...alt, key: "ArrowDown" })).toEqual({ x: 0, y: 24 });
  expect(moveKey({ ...alt, key: "ArrowDown", altKey: false })).toBeNull();
  expect(moveKey({ ...alt, key: "ArrowDown", metaKey: true })).toBeNull();
  expect(moveKey({ ...alt, key: "a" })).toBeNull();
});
