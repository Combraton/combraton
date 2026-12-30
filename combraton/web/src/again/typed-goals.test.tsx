import type { WorkView } from "@combraton/drawing/views";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { keepTypedGoal } from "./typed-goals.ts";

const Why = ({ work }: { readonly work: WorkView }) => whyNotSent(useDrawingEdits(work));

/** Why nothing may act on this work now, as every button that does so asks. */
const whyHeld = (work: WorkView) =>
  renderToStaticMarkup(
    <CallsContext value={callsOf("copy")}>
      <Why work={work} />
    </CallsContext>,
  );

function example(name: string): WorkView {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example “${name}”.`);
  return work;
}

const copy = example("copy");
const waits = "Your new goal is not saved yet. Save it in the Plan, or cancel it.";

const type = (goal: string) => keepTypedGoal(copy.workId, { goal, from: copy.goal });

afterEach(() => keepTypedGoal(copy.workId, null));

describe("a goal that is typed for a copy", () => {
  it("holds back what acts on the copy, and on no other work", () => {
    expect(whyHeld(copy)).toBe("");
    type("Something else");
    expect(whyHeld(copy)).toBe(waits);
    expect(whyHeld(example("copied"))).toBe("");
    keepTypedGoal(copy.workId, null);
    expect(whyHeld(copy)).toBe("");
  });

  it("holds back nothing while it is the one that the server has", () => {
    type(`${copy.goal} `);
    expect(whyHeld(copy)).toBe("");
    type("Something else");
    expect(whyHeld({ ...copy, goal: "Something else" })).toBe("");
  });

  // The field is gone then, so nobody could save or cancel it any more.
  it("holds back nothing once another window has started the copy", () => {
    type("Something else");
    expect(whyHeld({ ...copy, state: "running", runs: example("copied").runs })).toBe("");
  });
});
