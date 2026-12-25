import { describe, expect, it } from "@effect/vitest";

import { fitted, freeGround, readable, wholeFitted, zoomed } from "./view.ts";

const drawing = { width: 600, height: 1200 };

describe("how a drawing opens", () => {
  it("is whole and in the middle where it fits", () => {
    expect(fitted(drawing, { width: 1200, height: 1200 }, readable, null)).toEqual({
      scale: 1,
      x: 300,
      y: 600,
    });
  });

  it("is never blown up much", () => {
    expect(fitted(drawing, { width: 9000, height: 9000 }, readable, null).scale).toBe(1.12);
  });

  it("stays readable where it does not fit, and starts at its top", () => {
    const view = fitted(drawing, { width: 1200, height: 510 }, readable, null);
    expect(view).toEqual({ scale: 0.85, x: 300, y: 300 });
  });

  it("shows the step that matters where it does not fit, and no empty ground below it", () => {
    const free = { width: 1200, height: 510 };
    const at = (top: number) => ({ left: 170, right: 430, top, bottom: top + 80 });
    expect(fitted(drawing, free, readable, at(660)).y).toBe(700);
    expect(fitted(drawing, free, readable, at(1120)).y).toBe(900);
  });

  it("begins at the left edge of a step that is wider than the screen", () => {
    const card = { left: 60, right: 540, top: 0, bottom: 80 };
    const { x, scale } = fitted(drawing, { width: 255, height: 510 }, readable, card);
    expect(x - 255 / scale / 2).toBe(60);
  });
});

describe("Fit", () => {
  it("shows the whole drawing, however long it is", () => {
    const view = wholeFitted(drawing, { width: 1200, height: 600 });
    expect(view).toEqual({ scale: 0.5, x: 300, y: 600 });
  });
});

describe("zoom", () => {
  it("keeps the point under the pointer where it is", () => {
    const before = { scale: 1, x: 300, y: 600 };
    const point = { x: 100, y: 500 };
    const after = zoomed(before, 1.25, point);
    const onScreen = (view: typeof before) => (point.x - view.x) * view.scale;
    expect(after.scale).toBe(1.25);
    expect(onScreen(after)).toBeCloseTo(onScreen(before));
  });

  it("ends at a smallest and a largest size", () => {
    const view = { scale: 1, x: 0, y: 0 };
    expect(zoomed(view, 100, view).scale).toBe(1.6);
    expect(zoomed(view, 0.001, view).scale).toBe(0.3);
  });
});

describe("the free ground", () => {
  it("is what the strip and the bar leave", () => {
    const screen = { width: 1000, height: 800 };
    const free = freeGround(screen, { top: 60, bottom: 100, left: 0 });
    expect(free).toEqual({ width: 968, height: 620 });
    expect(freeGround(screen, { top: 60, bottom: 100, left: 212 }).width).toBe(756);
  });
});
