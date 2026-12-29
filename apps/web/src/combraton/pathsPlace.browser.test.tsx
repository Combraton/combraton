// Which path the page of a piece of work is on: the address says it, also after a reload.
import "../index.css";

import type { WorkView } from "@combraton/drawing/views";
import {
  type Calls,
  CallsContext,
  HostContext,
  plainDrawing,
  type WorkPlace,
} from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { works } from "@combraton/web/examples/works.ts";
import { WorkPage } from "@combraton/web/work-page";
import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { rememberPanel } from "./liveExample";
import { placeOf, searchOf } from "./workAddress";

const cards = () => [...document.querySelectorAll<HTMLElement>("[data-step]")];
const button = (key: string) =>
  document.querySelector<HTMLElement>(`[data-step="${key}"] > button`)!;
const list = () => document.querySelector("section[aria-label='What changed']");
const panel = () => document.querySelector("aside")?.textContent ?? "";
const pressed = (label: string) =>
  document.querySelector(`[aria-label="${label}"] [aria-pressed="true"]`)?.textContent;
const shown = () => pressed("Which path this drawing shows");
// The link of "All steps" leads back too. From the receipt and the comparison the name of the work does.
const wayBack = (other: string) => (other === "All steps" ? other : works.get("two-paths")!.title);

// A work whose updates the test sends itself.
function told(name: string, start: Partial<WorkView> = {}) {
  const example = works.get(name)!;
  const listeners = new Set<(work: WorkView) => void>();
  let now: WorkView = { ...example, ...start };
  const calls: Calls = {
    ...callsOf(name),
    watchWork: (_input, onUpdate) => {
      const tell = (work: WorkView) => onUpdate({ type: "whole", work });
      listeners.add(tell);
      tell(now);
      return () => listeners.delete(tell);
    },
  };
  const tell = (change: Partial<WorkView>) => {
    now = { ...now, ...change };
    for (const listener of listeners) listener(now);
  };
  return { name, calls, tell, runs: example.runs };
}

// The page with its address, and a button that loads it anew from that address alone.
function Window({
  name,
  calls,
  width,
  start,
}: {
  name: string;
  calls: Calls;
  width: number;
  start: Partial<WorkPlace>;
}) {
  const [place, setPlace] = useState<WorkPlace>({ ...plainDrawing, ...start });
  const [loaded, setLoaded] = useState(0);
  const [host] = useState(() => ({
    ...fakeHost(() => undefined),
    openWork: (_workId: string, next: Partial<WorkPlace> = {}) =>
      setPlace({ ...plainDrawing, ...next }),
  }));
  const reload = () => {
    const address = new URLSearchParams(Object.entries(searchOf(place)));
    setPlace(placeOf(Object.fromEntries(address)));
    setLoaded((now) => now + 1);
  };
  return (
    <HostContext value={host}>
      <CallsContext value={calls}>
        <div className="flex h-[900px] flex-col" style={{ width }}>
          <button type="button" onClick={reload}>
            Reload
          </button>
          <WorkPage key={loaded} workId={name} place={place} />
        </div>
      </CallsContext>
    </HostContext>
  );
}

const open = async (
  work: { name: string; calls: Calls },
  width = 1152,
  start: Partial<WorkPlace> = {},
) => {
  // Without the panel of the whole workflow there is room for both paths.
  const remembered = rememberPanel("hidden");
  const screen = await render(<Window {...work} width={width} start={start} />);
  const press = (name: string) => screen.getByRole("button", { name, exact: true }).click();
  const leave = async () => {
    remembered[Symbol.dispose]();
    await screen[Symbol.asyncDispose]();
  };
  return { press, [Symbol.asyncDispose]: leave };
};

describe("a page that was open from the start", () => {
  it("shows what changed, and then both paths, once they are there", async () => {
    const work = told("two-paths", { state: "drawing", workflow: null, runs: [] });
    await using _page = await open(work);
    await expect.poll(() => document.body.textContent).toContain("An agent is drawing");
    const { workflow, state } = works.get("two-paths")!;
    work.tell({ workflow, state, runs: work.runs.slice(0, 1) });
    await expect.poll(list).not.toBeNull();
    work.tell({ runs: work.runs });
    await expect.poll(shown).toBe("Both");
    expect(cards()).toHaveLength(10);
  });
});

describe("the path that the person chose", () => {
  it("stays after a reload, a visit to another page, and with a card open", async () => {
    await using page = await open(told("two-paths"));
    await page.press("First path");
    await page.press("Reload");
    await expect.poll(shown).toBe("First path");
    expect(cards()).toHaveLength(7);
    for (const other of ["All steps", "Receipt", "Compare"]) {
      await page.press(other);
      await expect.poll(shown).toBeUndefined();
      await page.press("Reload");
      await page.press(wayBack(other));
      await expect.poll(shown).toBe("First path");
    }
    await page.press("See the receipt");
    await page.press(wayBack("Receipt"));
    await expect.poll(shown).toBe("First path");
    button("build").click();
    await expect.poll(panel).toContain("Added a retry queue");
    await page.press("Reload");
    await expect.poll(panel).toContain("Added a retry queue");
    expect(shown()).toBe("First path");
    await page.press("Show the drawing");
    await expect.poll(panel).toBe("");
    expect(shown()).toBe("First path");
  });

  it("is both on a phone too, when the person chose that", async () => {
    await using page = await open(told("two-paths"), 360);
    await expect.poll(shown).toBe("New path");
    await page.press("Both");
    await page.press("Reload");
    await expect.poll(shown).toBe("Both");
  });
});

describe("the first path on a narrow window", () => {
  const first = { runId: told("two-paths").runs[0]!.runId };

  it("is what a link to it opens", async () => {
    await using page = await open(told("two-paths"), 360, first);
    await expect.poll(shown).toBe("First path");
    await page.press("More");
    await page.press("Receipt");
    await expect.poll(() => pressed("Which path this receipt is for")).toBe("First path");
  });

  it("stays when one of its cards is closed", async () => {
    await using page = await open(told("two-paths"), 360, { ...first, stepId: "build" });
    await expect.poll(panel).toContain("Added a retry queue");
    await page.press("Show the drawing");
    await expect.poll(panel).toBe("");
    expect(shown()).toBe("First path");
  });

  it("stays when it was picked on the receipt or in All steps", async () => {
    for (const other of ["Receipt", "All steps"]) {
      await using page = await open(told("two-paths"), 360);
      await expect.poll(shown).toBe("New path");
      await page.press("More");
      await page.press(other);
      await page.press("First path");
      // The link leads back too, and in a small window it is behind "More". The name of the work is not.
      if (wayBack(other) === other) await page.press("More");
      await page.press(wayBack(other));
      await expect.poll(shown).toBe("First path");
    }
  });
});

describe("the header while both paths are shown", () => {
  const steps = "Which path these steps are of";
  const receipt = "Which path this receipt is for";

  it("means the new path once no card of the first one is open", async () => {
    await using page = await open(told("two-paths"));
    await expect.poll(shown).toBe("Both");
    button("first:build").click();
    await expect.poll(panel).toContain("First path");
    await page.press("Receipt");
    await expect.poll(() => pressed(receipt)).toBe("First path");
    await page.press(wayBack("Receipt"));
    await expect.poll(shown).toBe("Both");
    await page.press("All steps");
    await expect.poll(() => pressed(steps)).toBe("New path");
    await page.press("All steps");
    button("first:build").click();
    await expect.poll(panel).toContain("First path");
    button("first:build").focus();
    await userEvent.keyboard("{Escape}");
    await expect.poll(panel).toBe("");
    expect(shown()).toBe("Both");
    await page.press("Receipt");
    await expect.poll(() => pressed(receipt)).toBe("New path");
  });
});

describe("the list of what changed", () => {
  const abreast = (count: number) => {
    const work = told("done");
    const [run] = work.runs;
    const beside = Array.from({ length: count - 2 }, (_, index) => `more-${index}`);
    const [read, ...others] = run!.workflow.steps;
    const more = beside.map((id) => ({ ...read!, id, name: `Read ${id}` }));
    work.tell({
      runs: [{ ...run!, workflow: { ...run!.workflow, steps: [read!, ...more, ...others] } }],
    });
    return work;
  };

  it("is there only where no card has to stand below it", async () => {
    for (const [count, isThere] of [
      [3, true],
      [4, false],
    ] as const) {
      await using _page = await open(abreast(count), 1184);
      await expect.poll(() => cards().length).toBe(5 + count);
      await expect.poll(() => list() !== null).toBe(isThere);
      const right = () => list()?.getBoundingClientRect().right ?? 0;
      const lefts = () => cards().map((card) => card.getBoundingClientRect().left);
      // The drawing takes its place once the list has got its own.
      await expect.poll(() => Math.min(...lefts()) > right()).toBe(true);
    }
  });
});

describe("the keyboard on a card that both paths share", () => {
  it("goes to the card of the new path when the step gets two cards", async () => {
    const work = told("paths-review-again");
    await using _page = await open(work);
    await expect.poll(() => button("build")).not.toBeNull();
    button("build").focus();
    const again = work.runs.map((run) => ({
      ...run,
      steps: run.steps.map((one) =>
        one.stepId === "build" && run.path === "second"
          ? { ...one, state: "working" as const, reused: false }
          : one,
      ),
    }));
    work.tell({ runs: again });
    const focused = () => document.activeElement?.closest("[data-step]")?.getAttribute("data-step");
    await expect.poll(focused).toBe("second:build");
  });
});
