import { describe, expect, it } from "vite-plus/test";

import { timeOf, timeOrDay } from "./time.ts";

describe("when something was said", () => {
  const now = Date.parse("2026-12-24T20:00:00.000Z");

  it("is only the time today, by the calendar of the person", () => {
    expect(timeOf("2026-12-24T18:35:00.000Z", now, "Europe/London")).toBe("18:35");
    // In India both are already the 25th.
    expect(timeOf("2026-12-24T18:35:00.000Z", now, "Asia/Kolkata")).toBe("00:05");
  });

  it("has its day when that is another one", () => {
    expect(timeOf("2026-12-24T18:25:00.000Z", now, "Asia/Kolkata")).toBe("24 Dec, 23:55");
    expect(timeOf("2026-12-23T23:59:00.000Z", now, "Europe/London")).toBe("23 Dec, 23:59");
    expect(timeOf("2025-12-24T18:35:00.000Z", now, "Europe/London")).toBe("24 Dec, 18:35");
  });

  it("is only the day of another one, where there is little room", () => {
    expect(timeOrDay("2026-12-24T18:35:00.000Z", now, "Europe/London")).toBe("18:35");
    expect(timeOrDay("2026-12-23T23:59:00.000Z", now, "Europe/London")).toBe("23 Dec");
  });

  it("is nothing for what is no time", () => {
    expect(timeOf("", now)).toBe("");
    expect(timeOrDay("", now)).toBe("");
  });
});
