import { describe, expect, it } from "@effect/vitest";

import { howLong } from "./how-long.ts";

describe("how long an agent has been drawing", () => {
  it("is said in seconds first, then in minutes", () => {
    expect(howLong(-5000)).toBe("for 0 seconds");
    expect(howLong(1400)).toBe("for 1 second");
    expect(howLong(59_999)).toBe("for 59 seconds");
    expect(howLong(61_000)).toBe("for 1 minute");
    expect(howLong(200_000)).toBe("for 3 minutes");
  });
});
