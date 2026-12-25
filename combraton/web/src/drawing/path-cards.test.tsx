import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { works } from "../../examples/works.ts";
import { HostContext } from "../host.ts";
import { Card } from "./card.tsx";
import { type BothPaths, bothPaths, cardsToSay, twoRuns } from "./path-cards.ts";

const bothOf = (name: string): BothPaths => {
  const work = works.get(name);
  const runs = work ? twoRuns(work) : null;
  if (!work || !runs) throw new Error(`There is no example "${name}" with two paths.`);
  return bothPaths(work, runs);
};
const cardAt = ({ cards }: BothPaths, key: string) => {
  const one = cards.find((card) => card.key === key);
  if (!one) throw new Error(`There is no card "${key}".`);
  return one;
};
// The words that are seen on a card.
const seenOn = ({ card, whose }: BothPaths["cards"][number]) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <Card
        card={card}
        whose={whose}
        place={{ left: 0, top: 0, right: 220, bottom: 56 }}
        label=""
        draft={false}
        open={false}
        tabbable={false}
        onOpen={() => undefined}
        onFocus={() => undefined}
      />
    </HostContext>,
  ).replaceAll(/<[^>]+>/g, " ");

describe("the cards of two paths", () => {
  it("belong to the run of their path, and a shared one to the first", () => {
    const both = bothOf("two-paths");
    expect(cardAt(both, "plan").run).toBe(both.runs.first);
    expect(cardAt(both, "first:build").run).toBe(both.runs.first);
    expect(cardAt(both, "second:build").run).toBe(both.runs.second);
    expect(both.progress.steps.map(({ stepId }) => stepId)).toContain("second:build");
  });

  it("say on one line that a step is at work, and not only with a colour", () => {
    const working = bothOf("paths-both-work").cards.filter(
      ({ card, whose }) => card.state?.tone === "working" && whose !== "both",
    );
    expect(working.length).toBeGreaterThan(1);
    for (const one of working) expect(seenOn(one)).toContain(one.card.state?.word ?? "nothing");
  });

  it("let what waits for the person stand out alone", () => {
    const loud = bothOf("paths-question").cards.filter(({ card }) => card.loud !== null);
    expect(loud.map(({ key }) => key)).toEqual(["second:window"]);
  });

  it("are said aloud with the name of their path, unless both share the step", () => {
    const names = cardsToSay(bothOf("two-paths")).map(({ step }) => step.name);
    expect(names).toContain("Plan the retry rules");
    expect(names).toContain("First path, Build the retry queue");
    expect(names).toContain("New path, Build the retry queue");
  });
});
