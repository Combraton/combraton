import { describe, expect, it } from "@effect/vitest";

import { mayHoldSecrets } from "./secret.ts";

describe("ignored files that are warned about", () => {
  it("are those whose name suggests passwords or keys", () => {
    for (const path of [
      ".env",
      "web/.env.local",
      "certs/dev.pem",
      "config/secrets.json",
      ".npmrc",
    ]) {
      expect(mayHoldSecrets(path), path).toBe(true);
    }
    for (const path of ["node_modules", "dist/main.js", "environment.md"]) {
      expect(mayHoldSecrets(path), path).toBe(false);
    }
  });
});
