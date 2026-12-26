import type { StepView } from "@combraton/drawing/views";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { works } from "../../examples/works.ts";
import { HostContext } from "../host.ts";
import { Card } from "./card.tsx";
import { cardsOf } from "./cards.ts";

const start = "2026-12-24T10:00:00.000Z";

type Change = Partial<Pick<StepView, "startedAt" | "line" | "doing">>;

// The card of "Read how sending works", which may change nothing.
function drawn(example: string, change: Change) {
  const work = works.get(example);
  if (!work?.workflow) throw new Error(`There is no example "${example}".`);
  const newest = work.runs.at(-1) ?? null;
  const run = newest && {
    ...newest,
    steps: newest.steps.map((one) => (one.stepId === "read" ? { ...one, ...change } : one)),
  };
  const card = cardsOf({ ...work, workflow: work.workflow, run, plainChat: null }).find(
    ({ step }) => step.id === "read",
  );
  if (!card) throw new Error("The example has no such step.");
  return renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <Card
        card={card}
        place={{ left: 0, top: 0, right: 264, bottom: 74 }}
        label=""
        draft={false}
        open={false}
        tabbable={false}
        onOpen={() => undefined}
        onFocus={() => undefined}
      />
    </HostContext>,
  );
}

const seen = (example: string, change: Change) =>
  drawn(example, change).replaceAll(/<[^>]+>/g, " ");

describe("the line under the name of a step that only reads", () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.parse(start) + 670_000 }));
  afterEach(() => void vi.useRealTimers());

  it("says so in a draft", () => {
    expect(seen("draft", {})).toContain("only reads");
  });

  it("has only the time once the step works, so that the card never grows by itself", () => {
    const words = seen("running", { startedAt: start, line: "Working" });
    expect(words).toContain("11m 10s");
    expect(words).not.toContain("only reads");
  });

  it("gives what the agent does now one line, so that the drawing does not move each second", () => {
    const doing = "Running npm test -- --run src/notify/queue.test.ts src/notify/send.test.ts";
    expect(drawn("running", { doing })).toMatch(new RegExp(`line-clamp-1[^>]*>${doing}<`));
  });
});
