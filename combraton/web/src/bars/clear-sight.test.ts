import { describe, expect, it } from "vite-plus/test";

import { besides, linesWithin, shiftInto } from "./clear-sight.ts";

const free = { left: 0, top: 100, right: 200, bottom: 200 };
const line = (top: number, right = 150, left = 10) => ({ left, right, top, bottom: top + 20 });

// "x" for a line of which both sides are in sight, "<" and ">" for only its start or its end.
const sight = (lines: Parameters<typeof linesWithin>[0], place = free) =>
  linesWithin(lines, place)
    .map(({ start, end }) => (start && end ? "x" : start ? "<" : end ? ">" : "."))
    .join("");

describe("the lines of a text in clear sight", () => {
  it("are all of them when all of it stands free", () => {
    expect(sight([line(100), line(120), line(180)])).toBe("xxx");
  });

  it("are not the ones that something covers, even in part", () => {
    expect(sight([line(90), line(150), line(185)])).toBe(".x.");
  });

  it("are none while a longer line between them is cut off at the side", () => {
    expect(sight([line(110, 150, 60), line(130, 230, 60), line(150, 150, 60)])).toBe("...");
  });

  it("begin and end one after the other where the text is wider than the place", () => {
    expect(sight([line(110, 260, 10)])).toBe("<");
    expect(sight([line(110, 190, -60)])).toBe(">");
  });

  it("are none where nothing is free, or where there is no text", () => {
    expect(sight([line(110)], { ...free, right: -40 })).toBe(".");
    expect(sight([])).toBe("");
  });

  it("know how wide they are beside the widest one", () => {
    expect(linesWithin([line(110, 110), line(130, 60)], free)).toMatchObject([
      { share: 1 },
      { share: 0.5 },
    ]);
  });
});

describe("the way into the free part", () => {
  it("is as short as it can be", () => {
    expect(shiftInto([20, 60], [0, 100], "start")).toBe(0);
    expect(shiftInto([-30, 10], [0, 100], "start")).toBe(-30);
    expect(shiftInto([90, 130], [0, 100], "end")).toBe(30);
  });

  it("goes to the end that matters where not everything fits", () => {
    expect(shiftInto([10, 210], [0, 100], "start")).toBe(10);
    expect(shiftInto([10, 210], [0, 100], "end")).toBe(110);
  });
});

describe("the zoom buttons", () => {
  const text = line(150);

  it("take nothing away where they are not over the text", () => {
    expect(besides({ left: 160, right: 190, top: 120, bottom: 190 }, text, free)).toBe(free);
  });

  it("leave what is beside a column, and what is over a row", () => {
    const column = { left: 140, right: 180, top: 110, bottom: 190 };
    expect(besides(column, text, free)).toEqual({ ...free, right: 140 });
    const row = { left: 20, right: 180, top: 165, bottom: 190 };
    expect(besides(row, text, free)).toEqual({ ...free, bottom: 165 });
  });
});
