// What the person changed and has not sent: it stays while the page is open, and the page warns of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { watchUnsaved } from "../parts/warn-before-close.ts";
import { changesFrom, type Draft, keptChanges } from "./kept-changes.ts";

beforeEach(() => vi.stubGlobal("window", new EventTarget()));
afterEach(() => vi.unstubAllGlobals());

const about = { workId: "work-1", runId: "run-1", stepId: "build", name: "Build it" };
const brief: Draft = { part: "brief", was: "Build it well." };
const warned = () => {
  let places: readonly string[] = [];
  watchUnsaved((now) => void (places = now))();
  return places;
};

describe("what the person changed", () => {
  it("is a change only when it says something else than before", () => {
    expect(changesFrom([brief])).toEqual([]);
    expect(changesFrom([{ ...brief, text: "Build it well." }])).toEqual([]);
    expect(changesFrom([{ ...brief, text: " Build it fast. " }])).toEqual([
      { part: "brief", text: " Build it fast. " },
    ]);
    // An empty text says nothing to the agent, so the part is left out.
    expect(changesFrom([{ ...brief, text: "  " }])).toEqual([{ part: "brief", text: null }]);
    expect(changesFrom([{ ...brief, text: "Build it fast.", isOff: true }])).toEqual([
      { part: "brief", text: null },
    ]);
    expect(
      changesFrom([
        { part: "handOff", id: "plan", was: "One key.", isOff: true },
        { part: "memory", id: "memory-1", was: "Use UTC", isOff: true },
      ]),
    ).toEqual([
      { part: "handOff", stepId: "plan", text: null },
      { part: "memory", memoryId: "memory-1", text: "Use UTC" },
    ]);
  });

  it("came too late only where the new path began without it", () => {
    const kept = keptChanges();
    const note: Draft = { part: "memory", id: "memory-1", was: "Use UTC", isOff: true };
    kept.change(about, { ...brief, text: "Build it fast." });
    kept.change(about, note);
    kept.write(about, "No new table.");
    // The answer was lost on the way, and the path has begun with all but the note from memory.
    const from = { runId: "run-1", stepId: "build", kind: "redo", note: "No new table." } as const;
    kept.close("work-1", null, { ...from, changes: [{ part: "brief", text: "Build it fast." }] });
    expect(kept.of(about)).toEqual({ drafts: [note], note: "", by: null, isLate: true });

    const other = { ...about, runId: "run-9", workId: "work-9" };
    kept.write(other, "No new table.");
    kept.close("work-9", null, { ...from, runId: "run-9" });
    expect(kept.of(other).isLate).toBe(false);
    expect(kept.of(other).note).toBe("");
  });

  it("is kept and warned about until it is sent, put back or cannot be sent any more", () => {
    const kept = keptChanges();
    const listener = vi.fn();
    kept.subscribe(listener);
    kept.change(about, { ...brief, text: "Build it fast." });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(kept.of(about).drafts).toEqual([{ ...brief, text: "Build it fast." }]);
    expect(warned()).toEqual(["Your changes to what “Build it” is given"]);
    expect(kept.of({ ...about, stepId: "plan" }).drafts).toEqual([]);

    kept.change(about, brief);
    expect(warned()).toEqual([]);
    kept.write(about, "No new table.");
    expect(warned()).toHaveLength(1);

    kept.close("another work", null);
    kept.close("work-1", "run-1");
    expect(kept.of(about).note).toBe("No new table.");
    // The work has its new path, so nothing can start from here.
    kept.close("work-1", null);
    expect(kept.of(about)).toMatchObject({ note: "No new table.", isLate: true });
    expect(warned()).toEqual([]);
    kept.drop(about);
    expect(kept.of(about)).toMatchObject({ drafts: [], note: "", isLate: false });
  });
});
