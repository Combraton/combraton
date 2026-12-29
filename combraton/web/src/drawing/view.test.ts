import { describe, expect, it } from "@effect/vitest";

import {
  aroundOf,
  besideZoom,
  coveredFor,
  fitted,
  freeGround,
  readable,
  wholeFitted,
  zoomed,
} from "./view.ts";

const drawing = { width: 600, height: 1200 };

describe("how a drawing opens", () => {
  it("is whole and in the middle where it fits", () => {
    expect(fitted(drawing, { width: 1200, height: 1200 }, readable, null)).toEqual({
      scale: 1,
      x: 300,
      y: 600,
    });
  });

  it("has its cards in the middle, and not its cards with the words beside its loops", () => {
    const withWords = { width: 600, height: 300, origin: { x: 200, y: 12 } };
    const xOf = (width: number) => fitted(withWords, { width, height: 300 }, 1, null).x;
    expect(xOf(1200)).toBe(200);
    // Here all of it fits only when the cards make room.
    expect(xOf(700)).toBe(250);
    expect(xOf(600)).toBe(300);
  });

  it("stands still for a card that is asked for, when all of it is seen", () => {
    const card = { left: 400, right: 600, top: 0, bottom: 80 };
    expect(fitted(drawing, { width: 1200, height: 1200 }, readable, card).x).toBe(300);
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

describe("a column in the corner", () => {
  const covered = { top: 300, bottom: 80, left: 0, corner: { right: 260, top: 120 } };

  it("leaves the room beside it to a drawing that does not reach it", () => {
    const { top } = coveredFor(drawing, { width: 1200, height: 900 }, covered);
    expect(top).toBe(120);
  });

  it("keeps the whole height from a drawing that would lie under it", () => {
    expect(coveredFor(drawing, { width: 900, height: 900 }, covered)).toBe(covered);
    expect(coveredFor({ ...drawing, width: 1100 }, { width: 1200, height: 900 }, covered)).toBe(
      covered,
    );
    const without = { top: 300, bottom: 80, left: 0 };
    expect(coveredFor(drawing, { width: 1200, height: 900 }, without)).toBe(without);
  });
});

describe("the zoom buttons at the right of the bottom", () => {
  const covered = { top: 60, bottom: 100, left: 0 };
  const zoom = { width: 60, height: 130 };
  const screen = { width: 624, height: 900 };

  it("take no room from a drawing that does not reach under them", () => {
    expect(besideZoom({ width: 300, height: 700 }, screen, covered, zoom)).toBe(covered);
    // It is as wide as the ground, and ends above them.
    expect(besideZoom({ width: 590, height: 300 }, screen, covered, zoom)).toBe(covered);
  });

  it("keep their own column beside a drawing that would lie under them", () => {
    const wide = { width: 560, height: 700 };
    const kept = besideZoom(wide, screen, covered, zoom);
    expect(kept.right).toBe(60);
    const free = freeGround(screen, kept);
    const { x, scale } = fitted(wide, free, readable, null);
    const rightEdge = 16 + free.width / 2 + (wide.width - x) * scale;
    expect(rightEdge).toBeLessThanOrEqual(screen.width - zoom.width);
  });
});

describe("Fit", () => {
  it("shows the whole drawing, however long it is", () => {
    const view = wholeFitted(drawing, { width: 1200, height: 600 });
    expect(view).toEqual({ scale: 0.5, x: 300, y: 600 });
  });

  it("shows every card, however far apart they were put", () => {
    const view = wholeFitted({ width: 5000, height: 1200 }, { width: 1000, height: 600 });
    expect(view).toEqual({ scale: 0.2, x: 2500, y: 600 });
    // From there the buttons go on in small steps.
    expect(zoomed(view, 1.2, view).scale).toBeCloseTo(0.24);
    expect(zoomed(view, 1 / 1.2, view).scale).toBe(0.2);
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

describe("the ground around a drawing", () => {
  const screen = { width: 1000, height: 800 };
  const middle = { x: 500, y: 400 };

  it("is a good part of the screen on each side", () => {
    const view = { scale: 1, x: 300, y: 600 };
    expect(aroundOf(view, drawing, screen, middle)).toEqual({
      left: 600,
      right: 600,
      top: 480,
      bottom: 480,
    });
  });

  it("is always enough to show what the person looks at, wherever that is", () => {
    for (const view of [
      { scale: 1, x: -400, y: -900 },
      { scale: 0.3, x: 3000, y: 5000 },
      { scale: 1.6, x: 300, y: 600 },
    ]) {
      const { left, right, top, bottom } = aroundOf(view, drawing, screen, middle);
      const scroll = { x: left + view.x * view.scale - 500, y: top + view.y * view.scale - 400 };
      const size = {
        x: left + right + drawing.width * view.scale,
        y: top + bottom + drawing.height * view.scale,
      };
      expect(scroll.x).toBeGreaterThanOrEqual(0);
      expect(scroll.y).toBeGreaterThanOrEqual(0);
      expect(scroll.x + screen.width).toBeLessThanOrEqual(size.x);
      expect(scroll.y + screen.height).toBeLessThanOrEqual(size.y);
    }
  });
});
