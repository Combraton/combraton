// Which due times are over when somebody looks at the clock, and which one can still start.
import type { ScheduleTimes } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { dueTimes } from "../src/due-times.ts";
import { nextInUtc } from "./fake-clock.ts";

const at = (text: string) => DateTime.toUtc(DateTime.makeUnsafe(`2026-12-${text}Z`));
const say = (moment: DateTime.Utc) => DateTime.formatIso(moment).slice(8, 16);

const daily: ScheduleTimes = { kind: "days", at: "09:00", weekdays: [0, 1, 2, 3, 4, 5, 6] };
const hourly: ScheduleTimes = { kind: "hours", every: 1, firstAt: "09:00" };

const look = (times: ScheduleTimes, after: string, now: string) => {
  const first = times.kind === "hours" ? at("01T09:00") : null;
  const next = (from: DateTime.Utc) => nextInUtc(times, from, first);
  const { inTime, missed } = dueTimes(next, { after: at(after), now: at(now) });
  return {
    inTime: inTime && say(inTime),
    missed: missed && `${missed.count}: ${say(missed.since)} to ${say(missed.last)}`,
  };
};

describe("dueTimes", () => {
  it("finds nothing before the time, and the time as soon as it is there", () => {
    expect(look(daily, "10T09:00", "11T08:59:59")).toEqual({ inTime: null, missed: null });
    expect(look(daily, "10T09:00", "11T09:00")).toEqual({ inTime: "11T09:00", missed: null });
  });

  it("does not find a time again that was looked at", () => {
    expect(look(daily, "11T09:00", "11T09:00:05")).toEqual({ inTime: null, missed: null });
  });

  it("lets a time still start ten minutes late, and not later", () => {
    expect(look(daily, "10T12:00", "11T09:10")).toEqual({ inTime: "11T09:00", missed: null });
    expect(look(daily, "10T12:00", "11T09:10:01")).toEqual({
      inTime: null,
      missed: "1: 11T09:00 to 11T09:00",
    });
  });

  it("counts three times over which the computer slept as one line", () => {
    expect(look(hourly, "10T12:00", "10T15:30")).toEqual({
      inTime: null,
      missed: "3: 10T13:00 to 10T15:00",
    });
  });

  it("starts at most the last one of them, when that is not long ago", () => {
    expect(look(hourly, "10T12:00", "10T15:04")).toEqual({
      inTime: "10T15:00",
      missed: "2: 10T13:00 to 10T14:00",
    });
  });

  it("stops counting where nobody would read the number any more", () => {
    const next = (from: DateTime.Utc) => nextInUtc(hourly, from, at("01T09:00"));
    // A clock that is wrong by thousands of years must not keep the server busy either.
    const now = DateTime.toUtc(DateTime.makeUnsafe("9000-12-01T00:30Z"));
    const { missed } = dueTimes(next, { after: at("01T09:00"), now });
    expect(missed?.count).toBe(10_000);
    expect(missed && DateTime.formatIso(missed.last)).toBe("9000-12-01T00:00:00.000Z");
  });
});
