import { describe, expect, it } from "@effect/vitest";

import { dayWords, timeWords } from "./time-words.ts";

describe("timeWords", () => {
  // Without a zone these are times of the computer that runs the test, as a person reads them.
  const now = Date.parse("2026-12-25T12:00:00");

  it("says how long ago it was, up to a week", () => {
    expect(timeWords("2026-12-25T11:59:30", now)).toBe("now");
    expect(timeWords("2026-12-25T11:48:00", now)).toBe("12 min");
    expect(timeWords("2026-12-25T10:00:00", now)).toBe("2 h");
    expect(timeWords("2026-12-24T11:00:00", now)).toBe("1 day");
    expect(timeWords("2026-12-22T12:00:00", now)).toBe("3 days");
  });

  it("gives the day after that, with the year when it is another one", () => {
    expect(timeWords("2026-12-16T12:00:00", now)).toBe("16 Dec");
    expect(timeWords("2025-12-25T12:00:00", now)).toBe("25 Dec 2025");
  });

  it("is `now` for a clock that runs a little ahead, and empty for no time", () => {
    expect(timeWords("2026-12-25T12:01:00", now)).toBe("now");
    expect(timeWords("", now)).toBe("");
  });
});

describe("dayWords", () => {
  const now = Date.parse("2026-12-25T00:30:00");

  it("names the day as the person's calendar has it", () => {
    expect(dayWords("2026-12-25T00:10:00", now)).toBe("Today");
    expect(dayWords("2026-12-25T00:31:00", now)).toBe("Today");
    expect(dayWords("2026-12-24T23:50:00", now)).toBe("Yesterday");
    expect(dayWords("2026-12-24T00:01:00", now)).toBe("Yesterday");
    expect(dayWords("2026-12-23T23:59:00", now)).toBe("23 Dec");
    expect(dayWords("2025-12-25T12:00:00", now)).toBe("25 Dec 2025");
    expect(dayWords("", now)).toBe("");
  });
});
