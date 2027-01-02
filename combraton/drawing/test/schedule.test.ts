// Which times a schedule can have, and that every open page gets it with its work.
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { LongestTime, ScheduleTimes, WorkListUpdate, WorkUpdate } from "../src/views/index.ts";
import { example } from "./examples.ts";
import { schedule } from "./schedule.ts";

const readWork = Schema.decodeUnknownSync(WorkUpdate);
const readRow = Schema.decodeUnknownSync(WorkListUpdate);

it("comes with the work and with its row", () => {
  const whole = { type: "whole", work: { ...example.work, schedule } };
  expect(readWork(whole)).toEqual(whole);
  const row = { type: "row", row: { ...example.row, schedule } };
  expect(readRow(row)).toEqual(row);
});

const isTime = Schema.is(ScheduleTimes);

it.each([
  { kind: "days", at: "00:00", weekdays: [0, 6] },
  { kind: "days", at: "23:59", weekdays: [1, 2, 3, 4, 5] },
  { kind: "hours", every: 168, firstAt: "18:00" },
])("can be $kind at $at $firstAt", (times) => {
  expect(isTime(times)).toBe(true);
});

it.each([
  { kind: "days", at: "24:00", weekdays: [1] },
  { kind: "days", at: "9:00", weekdays: [1] },
  { kind: "days", at: "09:00", weekdays: [] },
  { kind: "days", at: "09:00", weekdays: [7] },
  { kind: "hours", every: 0, firstAt: "09:00" },
  { kind: "hours", every: 1.5, firstAt: "09:00" },
  // No kind has a date, so nobody can ask for the 31st of February.
  { kind: "once", at: "2027-02-31T09:00:00" },
])("refuses a time that no clock shows: %o", (times) => {
  expect(isTime(times)).toBe(false);
});

it("always has a limit, and none is longer than a day", () => {
  expect([1, 60, 1440].every(Schema.is(LongestTime))).toBe(true);
  expect([0, -1, 1441, 0.5, null, Infinity].some(Schema.is(LongestTime))).toBe(false);
});
