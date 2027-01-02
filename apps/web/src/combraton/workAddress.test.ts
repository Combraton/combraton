import { plainDrawing, type WorkPlace } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";

import { placeOf, searchOf } from "./workAddress";

describe("the address of a piece of work", () => {
  it("is short for the plain drawing", () => {
    expect(searchOf(plainDrawing)).toEqual({});
    expect(placeOf({})).toEqual(plainDrawing);
  });

  it("holds the whole place, so that a reload leads back to it", () => {
    const places: readonly WorkPlace[] = [
      { page: "drawing", runId: "run-1", stepId: "build", paths: "both" },
      { page: "receipt", runId: "run-1", stepId: null, paths: "one" },
      { page: "steps", runId: null, stepId: "build" },
      { page: "drawing", runId: null, stepId: "build", tab: "changes" },
      { page: "drawing", runId: null, stepId: null, whole: "plan" },
      { page: "workflow", runId: "run-1", stepId: null, whole: "changes" },
    ];
    for (const place of places) expect(placeOf({ ...searchOf(place) })).toEqual(place);
  });

  it("names the tab of the whole workflow in words of its own", () => {
    expect(searchOf({ ...plainDrawing, whole: "plan" })).toEqual({ whole: "plan" });
    expect(searchOf({ ...plainDrawing, page: "workflow" })).toEqual({ page: "workflow" });
  });

  it("opens an old link as before, with no tab of the workflow in it", () => {
    expect(placeOf({ run: "run-1", step: "build" })).toEqual({
      page: "drawing",
      runId: "run-1",
      stepId: "build",
    });
    expect(placeOf({ page: "steps", run: "run-1" })).toEqual({
      page: "steps",
      runId: "run-1",
      stepId: null,
    });
  });

  it("leaves out what it does not know", () => {
    const unknown = { page: "nowhere", run: 4, step: "", paths: "three", tab: "x", whole: "y" };
    expect(placeOf(unknown)).toEqual(plainDrawing);
  });
});
