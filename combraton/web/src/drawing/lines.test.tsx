import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { twoChecks } from "../../examples/pickup.ts";
import { runAt, step } from "../../examples/story.ts";
import { works } from "../../examples/works.ts";
import { Lines } from "./lines.tsx";
import { LoopWords } from "./loop-words.tsx";
import { layoutOf } from "./places.ts";

const plain = (page: string) => page.split(/<[^>]*>/).filter((words) => words !== "");

describe("the arrows of a run", () => {
  const work = works.get("draft");
  if (!work?.workflow) throw new Error("There is no drawing.");
  const { workflow } = work;
  const layout = layoutOf(workflow, new Map());
  const ways = (run: RunView | null) => {
    const page = renderToStaticMarkup(<Lines layout={layout} run={run} />);
    const found = [...page.matchAll(/data-way="(\w+)"/g)].map(([, way]) => way);
    return Object.fromEntries(layout.arrows.map((one, at) => [`${one.from} ${one.to}`, found[at]]));
  };

  it("are plain in a draft", () => {
    expect(new Set(Object.values(ways(null)))).toEqual(new Set(["plain"]));
  });

  it("show what was handed on, what is worked with, and what is still ahead", () => {
    const run = runAt("Building.", [
      step("read", "done"),
      step("errors", "working"),
      step("plan", "waiting"),
      step("window", "done"),
      step("build", "working"),
    ]);
    expect(ways(run)).toMatchObject({
      "read plan": "ahead",
      "errors plan": "ahead",
      "window build": "flowing",
      "build review": "ahead",
    });
    const later = runAt("Reviewing.", [step("window", "done"), step("build", "done")]);
    expect(ways(later)["window build"]).toBe("handed");
  });
});

describe("the words beside two checks in one row", () => {
  const words = (rounds: readonly [number, number] | null) => {
    const loops = (["tests", "lint"] as const).map((from, at) => ({
      from,
      backTo: "build",
      round: rounds?.[at] ?? 1,
      rounds: 3,
    }));
    const run = rounds && { ...runAt("Checking.", [step("build", "done")]), loops };
    const layout = layoutOf(twoChecks, new Map());
    return plain(
      renderToStaticMarkup(
        <LoopWords layout={layout} workflow={twoChecks} run={run} onMax={null} />,
      ),
    ).join("|");
  };

  it("say of each check in which round it is", () => {
    const page = words([2, 1]);
    expect(page).toContain("Notification tests. Goes back if the check fails.|round 2 of 3");
    expect(page).toContain("Style check. Goes back if the check fails.|round 1 of 3");
  });

  it("say before a run how often the work goes back at most", () => {
    expect(words(null)).toContain("Style check. Goes back if the check fails.|at most 2 times");
  });
});
