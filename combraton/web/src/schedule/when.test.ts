import { describe, expect, it } from "vite-plus/test";

import { firstWhen, minutesOf, timeOf, timesOf, type When, whenOf, wrongIn } from "./when.ts";

const at = (change: Partial<When>): When => ({ ...firstWhen, ...change });

describe("a time that is typed", () => {
  it.each([
    ["09:00", "09:00"],
    ["9:00", "09:00"],
    [" 7.30 ", "07:30"],
    ["0730", "07:30"],
    ["730", "07:30"],
    ["00:00", "00:00"],
    ["23:59", "23:59"],
  ])("%j is %s", (typed, time) => expect(timeOf(typed)).toBe(time));

  it.each(["", " ", "abc", "9", "24:00", "12:60", "9:0", "-1:00", "09:00:00", "9:00 pm"])(
    "%j is none",
    (typed) => expect(timeOf(typed)).toBeNull(),
  );
});

describe("the longest time", () => {
  it.each([
    ["1", 1],
    ["60", 60],
    [" 1440 ", 1440],
  ])("%j is %i minutes", (typed, minutes) => expect(minutesOf(typed)).toBe(minutes));

  it.each(["", "0", "1441", "abc", "1.5", "-5", "1e3", "٣"])("%j is none", (typed) =>
    expect(minutesOf(typed)).toBeNull(),
  );
});

describe("when it starts", () => {
  it("is every weekday at nine before anybody changes it", () => {
    expect(timesOf(firstWhen)).toEqual({ kind: "days", at: "09:00", weekdays: [1, 2, 3, 4, 5] });
  });

  it("is what the person chose, with the days in one order", () => {
    const days = at({ kind: "days", at: "7:30", weekdays: [4, 0, 1] });
    expect(timesOf(days)).toEqual({ kind: "days", at: "07:30", weekdays: [0, 1, 4] });
    const hours = at({ kind: "hours", every: "4", firstAt: "18:00" });
    expect(timesOf(hours)).toEqual({ kind: "hours", every: 4, firstAt: "18:00" });
  });

  it("is nothing while a field is wrong, and each says what", () => {
    const noDay = at({ kind: "days", weekdays: [] });
    expect(timesOf(noDay)).toBeNull();
    expect(wrongIn(noDay)).toEqual({ weekdays: "Choose at least one day." });
    expect(wrongIn(at({ at: "abc" }))).toEqual({
      at: "Write a time from 00:00 to 23:59, such as 09:00.",
    });
    const hours = at({ kind: "hours", every: "0", firstAt: "" });
    expect(timesOf(hours)).toBeNull();
    expect(wrongIn(hours)).toEqual({
      every: "Write a whole number from 1 to 168.",
      firstAt: "Write a time from 00:00 to 23:59, such as 09:00.",
    });
    expect(timesOf(at({ kind: "hours", every: "169" }))).toBeNull();
  });

  it("does not mind a wrong field that is not on the page", () => {
    expect(wrongIn(at({ every: "abc", weekdays: [] }))).toEqual({});
    expect(wrongIn(at({ kind: "hours", at: "abc" }))).toEqual({});
  });

  it("stands in the fields again as it was agreed", () => {
    const weekdays = { kind: "days", at: "09:00", weekdays: [5, 4, 3, 2, 1] } as const;
    expect(whenOf(weekdays)).toMatchObject({ kind: "weekdays", at: "09:00" });
    const days = { kind: "days", at: "07:30", weekdays: [1, 4] } as const;
    expect(whenOf(days)).toMatchObject({ kind: "days", at: "07:30", weekdays: [1, 4] });
    const hours = { kind: "hours", every: 4, firstAt: "18:00" } as const;
    expect(whenOf(hours)).toMatchObject({ kind: "hours", every: "4", firstAt: "18:00" });
    for (const times of [days, hours]) expect(timesOf(whenOf(times))).toEqual(times);
  });
});
