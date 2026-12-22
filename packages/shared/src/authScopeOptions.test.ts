import { describe, expect, it } from "@effect/vitest";

import { AUTH_SCOPE_OPTIONS } from "./authScopeOptions.ts";

describe("AUTH_SCOPE_OPTIONS", () => {
  it("offers no permission for T3 Connect", () => {
    expect(
      AUTH_SCOPE_OPTIONS.map((option) => option.scope).filter((scope) =>
        scope.startsWith("relay:"),
      ),
    ).toEqual([]);
  });
});
