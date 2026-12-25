import { describe, expect, it } from "vite-plus/test";

import { besides, endsWithin, shiftInto } from "./clear-sight.ts";

const free = { left: 0, top: 100, right: 200, bottom: 200 };
const line = (top: number, right = 150, left = 10) => ({ left, right, top, bottom: top + 20 });

describe("the lines of a text in clear sight", () => {
  it("are both ends when all of it stands free", () => {
    expect(endsWithin([line(100), line(120), line(180)], free)).toEqual({
      first: true,
      last: true,
    });
  });

  it("are not the ones that something covers, even in part", () => {
    expect(endsWithin([line(90), line(150)], free)).toEqual({ first: false, last: true });
    expect(endsWithin([line(110), line(185)], free)).toEqual({ first: true, last: false });
  });

  it("are none while a longer line between them is cut off at the side", () => {
    const lines = [line(110, 150, 60), line(130, 230, 60), line(150, 150, 60)];
    expect(endsWithin(lines, free)).toEqual({ first: false, last: false });
  });

  it("begin and end one after the other where the text is wider than the place", () => {
    expect(endsWithin([line(110, 260, 10)], free)).toEqual({ first: true, last: false });
    expect(endsWithin([line(110, 190, -60)], free)).toEqual({ first: false, last: true });
  });

  it("are none where nothing is free, or where there is no text", () => {
    expect(endsWithin([line(110)], { ...free, right: -40 })).toEqual({ first: false, last: false });
    expect(endsWithin([], free)).toEqual({ first: false, last: false });
  });
});

describe("the way into the free part", () => {
  it("is as short as it can be", () => {
    expect(shiftInto([20, 60], [0, 100], "first")).toBe(0);
    expect(shiftInto([-30, 10], [0, 100], "first")).toBe(-30);
    expect(shiftInto([90, 130], [0, 100], "last")).toBe(30);
  });

  it("goes to the end that matters where not everything fits", () => {
    expect(shiftInto([10, 210], [0, 100], "first")).toBe(10);
    expect(shiftInto([10, 210], [0, 100], "last")).toBe(110);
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
