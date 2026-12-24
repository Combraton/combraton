import { describe, expect, it } from "vite-plus/test";

import { workLinkRoute } from "./workLinks.ts";

describe("a combraton:// link to a run", () => {
  it.each([
    ["combraton://work/env-1/work-1", "/work/env-1/work-1"],
    ["combraton://work/env-1/work-1?run=run-1", "/work/env-1/work-1?run=run-1"],
    ["combraton-dev://work/env-1/work-1/?run=run-1", "/work/env-1/work-1?run=run-1"],
    // Nothing else of a link is taken over: it only shows the run.
    [
      "combraton://work/env-1/work-1?run=run-1&page=needsYou&answer=yes&allow=1#now",
      "/work/env-1/work-1?run=run-1",
    ],
  ])("%s opens %s", (link, route) => {
    expect(workLinkRoute(link)).toBe(route);
  });

  it.each([
    "combraton://work",
    "combraton://work/env-1",
    "combraton://work/env-1/work-1/start",
    "combraton://work/env-1/..%2Fsettings",
    "combraton://work/env-1/work%201",
    "combraton://work/env-1/work-1?run=%2F%2Fevil",
    "combraton://app/work/env-1/work-1",
    "combraton://new?prompt=hello",
    "https://work/env-1/work-1",
    "not a link",
  ])("%s opens nothing of a run", (link) => {
    expect(workLinkRoute(link)).toBeNull();
  });
});
