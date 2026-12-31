import { describe, expect, it } from "vite-plus/test";

import {
  awakeWords,
  isSameClock,
  jumpNote,
  momentWords,
  nextWords,
  openWords,
  shortNext,
  timesWords,
} from "./schedule-words.ts";

const days = (weekdays: readonly number[], at = "09:00") =>
  ({ kind: "days", at, weekdays }) as const;

// A Tuesday, 21:30 in India and 16:00 in London.
const now = Date.parse("2026-12-29T16:00:00Z");
const india = "Asia/Kolkata";

describe("when it starts, in words", () => {
  it.each([
    [days([1, 2, 3, 4, 5]), "Every weekday at 09:00"],
    [days([5, 1, 2, 4, 3]), "Every weekday at 09:00"],
    [days([0, 1, 2, 3, 4, 5, 6]), "Every day at 09:00"],
    [days([4, 1], "07:30"), "Every Monday and Thursday at 07:30"],
    [days([0, 6, 3]), "Every Wednesday, Saturday and Sunday at 09:00"],
    [days([0]), "Every Sunday at 09:00"],
    [{ kind: "hours", every: 4, firstAt: "18:00" }, "Every 4 hours"],
    [{ kind: "hours", every: 1, firstAt: "18:00" }, "Every hour"],
  ] as const)("%j", (times, words) => expect(timesWords(times)).toBe(words));
});

describe("the next time", () => {
  it.each([
    ["2026-12-29T18:00:00Z", "today, 23:30"],
    ["2026-12-30T03:30:00Z", "tomorrow, 09:00"],
    ["2026-12-31T02:00:00Z", "Thursday, 07:30"],
    ["2027-01-04T03:30:00Z", "Monday, 09:00"],
    // The same day of the next week must not read as today.
    ["2027-01-05T03:30:00Z", "Tuesday, 5 January, 09:00"],
    ["2026-12-28T03:30:00Z", "yesterday, 09:00"],
    ["2026-12-23T03:30:00Z", "Wednesday, 09:00"],
    ["2026-12-22T03:30:00Z", "Tuesday, 22 December, 09:00"],
  ])("%s is %s there", (at, words) => expect(momentWords(at, now, india)).toBe(words));

  it("is said to be not known when it cannot be read, and takes no page away", () => {
    expect(momentWords("soon", now, india)).toBe("a time that is not known");
    expect(nextWords("soon", now, india, india)).toBe("Next: a time that is not known.");
    expect(shortNext(days([1]), "soon", now, india)).toBe("Next: a time that is not known");
    expect(jumpNote(days([1]), "soon", india)).toBeNull();
  });

  it("is counted by the days of the computer that starts it, not by those of the reader", () => {
    // In London it is still Tuesday, and in India it is Wednesday in an hour.
    expect(momentWords("2026-12-29T19:30:00Z", now, india)).toBe("tomorrow, 01:00");
    expect(momentWords("2026-12-29T19:30:00Z", now, "Europe/London")).toBe("today, 19:30");
  });

  it("names the zone only where the clock of the reader shows another time", () => {
    expect(nextWords("2026-12-30T03:30:00Z", now, india, "Europe/London")).toBe(
      "Next: tomorrow, 09:00 (Asia/Kolkata).",
    );
    // Two names for one zone, and browsers do not agree which one is right.
    expect(nextWords("2026-12-30T03:30:00Z", now, india, "Asia/Calcutta")).toBe(
      "Next: tomorrow, 09:00.",
    );
  });

  it("tells zones apart that show the same time only in winter", () => {
    expect(isSameClock("Europe/London", "Africa/Abidjan", now)).toBe(false);
    expect(isSameClock("Europe/Berlin", "Europe/Paris", now)).toBe(true);
  });
});

describe("a time that the clock jumps over", () => {
  const berlin = "Europe/Berlin";
  it("is said when the next start is not at the time that was set", () => {
    // On 28 March 2027 it is 03:00 there right after 01:59.
    const jumped = jumpNote(days([0], "02:30"), "2027-03-28T01:30:00Z", berlin);
    expect(jumped).toBe("On that day the clock jumps over 02:30.");
  });

  it("is no word on every other day, and none for hours, which are counted", () => {
    expect(jumpNote(days([0], "02:30"), "2027-04-04T00:30:00Z", berlin)).toBeNull();
    const hours = { kind: "hours", every: 4, firstAt: "18:00" } as const;
    expect(jumpNote(hours, "2027-03-28T01:30:00Z", berlin)).toBeNull();
  });
});

describe("what has to stay on", () => {
  it("is named as the computer that runs Combraton where the page may be on another one", () => {
    const here = "while this computer is awake and Combraton is running";
    const there = "while Combraton is running and its computer is awake";
    expect((["macApp", "app", "thisComputer"] as const).map(awakeWords)).toEqual([
      here,
      here,
      here,
    ]);
    expect(awakeWords("elsewhere")).toBe(there);
  });

  it("says of a window only what is true where the reader is", () => {
    expect(openWords("macApp")).toBe("You can close the window, but do not quit the app.");
    expect(openWords("app")).toBe("Keep the app open: it ends with its last window.");
    expect(openWords("thisComputer")).toBe(
      "You can close this page, but Combraton has to keep running.",
    );
    expect(openWords("elsewhere")).toBe(
      "You can close this page, but Combraton has to keep running on its computer.",
    );
  });
});
