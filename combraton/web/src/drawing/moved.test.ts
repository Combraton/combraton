import { describe, expect, it } from "@effect/vitest";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { addAgent, connect } from "../edit/canvas-edits.ts";
import type { Box } from "./geometry.ts";
import {
  type Place,
  placeAt,
  type Places,
  sameSteps,
  scaled,
  stayed,
  withAdded,
  within,
} from "./moved.ts";
import { layoutOf, rowPlaces } from "./places.ts";

const none = new Map<string, number>();
const at = (places: Readonly<Record<string, Place>>): Places => new Map(Object.entries(places));
const cardOf = (places: Places, stepId: string, workflow = pickupWorkflow): Box => {
  const { cards, origin } = layoutOf(workflow, none, 1, places);
  const card = cards.get(stepId);
  if (!card) throw new Error(`There is no card "${stepId}".`);
  // As the person sees it: from the middle of the first row, however large the drawing got.
  return {
    left: card.left - origin.x,
    right: card.right - origin.x,
    top: card.top - origin.y,
    bottom: card.bottom - origin.y,
  };
};

describe("a card that was moved", () => {
  it("stands where it was put, and no other card moves", () => {
    const moved = at({ plan: { x: 300, y: -50 } });
    const [before, after] = [cardOf(at({}), "plan"), cardOf(moved, "plan")];
    expect([after.left - before.left, after.top - before.top]).toEqual([300, -50]);
    for (const { id } of pickupWorkflow.steps.filter((step) => step.id !== "plan")) {
      expect(cardOf(moved, id)).toEqual(cardOf(at({}), id));
    }
  });

  it("is inside the drawing's size, also past its left and upper edge", () => {
    const { cards, arrows, origin } = layoutOf(
      pickupWorkflow,
      none,
      1,
      at({ plan: { x: -900, y: -700 } }),
    );
    expect(cards.get("plan")?.left).toBe(12);
    expect(cards.get("plan")?.top).toBe(12);
    expect(origin.y).toBeGreaterThan(400);
    expect(arrows.map(({ path }) => path).join()).not.toMatch(/NaN|Infinity/);
  });

  it("is twice as far from its row when the text is twice as large", () => {
    const places = at({ plan: { x: 300, y: 50 } });
    const leftOf = (moved: Places) => {
      const { cards, origin } = layoutOf(pickupWorkflow, none, 2, moved);
      return (cards.get("plan")?.left ?? 0) - origin.x;
    };
    expect(leftOf(scaled(places, 2)) - leftOf(at({}))).toBe(600);
    expect(scaled(scaled(places, 2), 1 / 2)).toEqual(places);
  });

  it("takes its arrows along", () => {
    const pathTo = (places: Places) =>
      layoutOf(pickupWorkflow, none, 1, places).arrows.find(({ to }) => to === "tests")?.path;
    expect(pathTo(at({ tests: { x: 0, y: 200 } }))).not.toBe(pathTo(at({})));
  });

  it("comes back to the same place when it is read from where it stands", () => {
    const { places: rows } = rowPlaces(pickupWorkflow, none, 1, at({}));
    const corner = { x: 40, y: 50 };
    const place = placeAt(corner, "plan", { rows, places: at({}) });
    expect(cardOf(at({ plan: place }), "plan")).toMatchObject({ left: 40, top: 50 });
  });
});

describe("a card that was dropped on the empty ground", () => {
  const { workflow, stepId } = addAgent(pickupWorkflow, null, []);
  const free = at({ [stepId]: { x: 500, y: 300, free: true } });

  it("stands there, and the others stay where they were without it", () => {
    expect(cardOf(free, stepId, workflow)).toMatchObject({ left: 500, top: 300 });
    for (const { id } of pickupWorkflow.steps) {
      expect(cardOf(free, id, workflow)).toEqual(cardOf(at({}), id));
    }
  });

  it("stays there when an arrow comes to it", () => {
    const joined = connect(workflow, { from: "tests", to: stepId });
    expect(cardOf(free, stepId, joined)).toEqual(cardOf(free, stepId, workflow));
  });

  it("has a step that is added after it below it, and what stood there makes room", () => {
    const one = withAdded(free, { stepId: "one", afterId: stepId, height: 74 }, new Set());
    expect(one.get("one")).toEqual({ x: 500, y: 414, free: true });
    const two = withAdded(one, { stepId: "two", afterId: stepId, height: 74 }, new Set(["one"]));
    expect(two.get("two")).toEqual({ x: 500, y: 414, free: true });
    expect(two.get("one")).toEqual({ x: 500, y: 528, free: true });
  });
});

describe("a moved card whose arrows change", () => {
  it("stays where it is, although its row is another one now", () => {
    const joined = connect(pickupWorkflow, { from: "tests", to: "errors" });
    const places = at({ errors: { x: 120, y: 30 } });
    expect(sameSteps(pickupWorkflow, joined)).toBe(true);
    const rows = (workflow: typeof joined) => rowPlaces(workflow, none, 1, places).places;
    const next = stayed(places, rows(pickupWorkflow), rows(joined));
    expect(cardOf(next, "errors", joined)).toEqual(cardOf(places, "errors"));
    // And back again, as with Undo.
    expect(stayed(next, rows(joined), rows(pickupWorkflow))).toEqual(places);
  });
});

describe("a step with the id of one that was removed", () => {
  it("does not take over its place", () => {
    const old = at({ agent: { x: 9, y: 9 } });
    const added = { stepId: "agent", afterId: "plan", height: 74 };
    expect(withAdded(old, added, new Set()).has("agent")).toBe(false);
  });
});

describe("the limit of a kept place", () => {
  const { places: rows } = rowPlaces(pickupWorkflow, none, 1, at({}));

  it("is 2,000 px past the rows of a drawing that is smaller than that", () => {
    const far = at({ plan: { x: 1e12, y: 0 }, tests: { x: 0, y: -1e12 } });
    const near = within(far, rows, 1);
    const [plan, tests] = [cardOf(near, "plan"), cardOf(near, "tests")];
    expect(plan.left - Math.max(...[...rows.values()].map(({ right }) => right))).toBe(2000);
    expect(Math.min(...[...rows.values()].map(({ top }) => top)) - tests.bottom).toBe(2000);
  });

  it("is there for a card on the empty ground too, and also in a drawing of such cards only", () => {
    const free = at({ agent: { x: -1e12, y: 50, free: true } });
    expect(within(free, rows, 1).get("agent")?.x).toBeGreaterThan(-3000);
    expect(within(free, new Map(), 1).get("agent")).toEqual({ x: -2264, y: 50, free: true });
  });

  it("changes nothing for a place that is near", () => {
    const places = at({ plan: { x: 1200, y: -300 }, agent: { x: 5, y: 900, free: true } });
    expect(within(places, rows, 1)).toBe(places);
  });
});
