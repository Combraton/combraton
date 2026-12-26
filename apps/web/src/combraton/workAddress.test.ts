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
    ];
    for (const place of places) expect(placeOf({ ...searchOf(place) })).toEqual(place);
  });

  it("leaves out what it does not know", () => {
    expect(placeOf({ page: "nowhere", run: 4, step: "", paths: "three", tab: "x" })).toEqual(
      plainDrawing,
    );
  });
});
