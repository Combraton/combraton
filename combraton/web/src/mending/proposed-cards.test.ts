// The cards of a proposed drawing: which have a sign, which run they are of, and where those stand that go.
import { describe, expect, it } from "vite-plus/test";

import { proposed } from "../../examples/proposals.ts";
import { usualHeight } from "../drawing/geometry.ts";
import { layoutOf } from "../drawing/places.ts";
import { proposedDrawing, withGone } from "./proposed-cards.ts";

const drawn = (name: string) => {
  const { work, proposal } = proposed.find((one) => one.work.workId === name)!;
  return proposedDrawing(proposal.can!, work, proposal.runId);
};
const cardOf = (drawing: ReturnType<typeof drawn>, id: string) =>
  drawing.cards.find(({ step }) => step.id === id);

describe("the cards of a proposed drawing", () => {
  it("have signs, and those that go stand there too, without a state", () => {
    const drawing = drawn("ask-proposal");
    expect([...drawing.signs].map(([id, { says }]) => [id, says])).toEqual([
      ["twice", "New"],
      ["tests", "Changed"],
      ["review", "Removed"],
    ]);
    expect(drawing.gone).toEqual(["review"]);
    expect(drawing.workflow.steps.map(({ id }) => id)).not.toContain("review");
    expect(cardOf(drawing, "review")).toMatchObject({
      says: "Goes away, with its loop",
      state: null,
      requests: [],
    });
  });

  it("are those of the press, not of the whole proposal", () => {
    const drawing = drawn("ask-proposal-part");
    expect(drawing.gone).toEqual([]);
    expect(drawing.counted).toBe("1 new, 1 changed");
  });

  it("show the new command", () => {
    expect(cardOf(drawn("ask-proposal"), "tests")).toMatchObject({
      command: "npm test -- notify && npm run test:twice",
      showsCommand: true,
    });
  });

  it("are of the run only when the press goes on with it", () => {
    expect(drawn("ask-proposal").run?.runId).toBe("ask-proposal-run-1");
    expect(drawn("ask-proposal-draft").run).toBeNull();
  });
});

it("puts what goes right of everything, and not on another card", () => {
  const drawing = drawn("ask-proposal");
  const twoGone = {
    cards: [...drawing.cards, { ...cardOf(drawing, "review")!, step: { id: "more", after: [] } }],
    gone: ["review", "more"],
  } as unknown as typeof drawing;
  const before = layoutOf(drawing.workflow, new Map(), 1);
  const after = withGone(before, twoGone, new Map(), 1);
  const [first, second] = ["review", "more"].map((id) => after.cards.get(id)!);
  const right = Math.max(...[...before.cards.values()].map((one) => one.right));
  expect(first!.left).toBeGreaterThan(right);
  expect(first!.top).toBeGreaterThanOrEqual(before.cards.get("build")!.bottom);
  expect(second!.top).toBeGreaterThan(first!.bottom);
  expect(second!.bottom - second!.top).toBe(usualHeight);
  expect(after.width).toBeGreaterThan(second!.right);
  expect(after.height).toBeGreaterThan(second!.bottom);
  expect(after.order.slice(-2)).toEqual(["review", "more"]);
  // Without any that go the drawing stands as it is.
  expect(withGone(before, { ...drawing, gone: [] }, new Map(), 1)).toBe(before);
});
