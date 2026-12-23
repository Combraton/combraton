import { describe, expect, it } from "vite-plus/test";

import { ownThreadLinks } from "./ownThreadLinks.ts";

describe("ownThreadLinks", () => {
  it.each(["null", "app.example.com", "localhost:4773", ""])(
    "takes %j, which is no address, as none",
    (address) => {
      const links = ownThreadLinks(address);
      const text = "See http://localhost:4773/threads/env-1/thread-1";
      expect(links.known(text)).toBe(text);
      expect(links.written(text)).toBe(text);
    },
  );
});
