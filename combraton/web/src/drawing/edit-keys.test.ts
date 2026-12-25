import { describe, expect, it } from "@effect/vitest";

import { editKey } from "./edit-keys.ts";

const plain = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false };

describe("the keys that change a drawing", () => {
  it("add, connect and remove, also with a capital letter", () => {
    const asked = ["a", "L", "k", "C", "Delete", "Backspace"].map((key) =>
      editKey({ ...plain, key }),
    );
    expect(asked).toEqual(["agent", "review", "check", "connect", "remove", "remove"]);
  });

  it("do not remove with Shift, which cuts in a text, and still add with it", () => {
    const shifted = ["Delete", "Backspace", "A"].map((key) =>
      editKey({ ...plain, key, shiftKey: true }),
    );
    expect(shifted).toEqual([null, null, "agent"]);
  });

  it("move a card with Alt and an arrow, as long as they are held", () => {
    const held = { ...plain, altKey: true, repeat: true };
    expect(editKey({ ...held, key: "ArrowLeft" })).toEqual({ x: -24, y: 0 });
    expect(editKey({ ...held, key: "ArrowDown" })).toEqual({ x: 0, y: 24 });
    expect(editKey({ ...plain, key: "ArrowDown" })).toBeNull();
  });

  it("leave shortcuts alone, such as copying, and count a held key once", () => {
    expect(editKey({ ...plain, key: "c", metaKey: true })).toBeNull();
    expect(editKey({ ...plain, key: "a", ctrlKey: true })).toBeNull();
    expect(editKey({ ...plain, key: "a", altKey: true })).toBeNull();
    expect(editKey({ ...plain, key: "Backspace", repeat: true })).toBeNull();
    expect(editKey({ ...plain, key: "toString" })).toBeNull();
  });
});
