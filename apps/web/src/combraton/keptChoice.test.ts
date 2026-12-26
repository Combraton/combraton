import { ProjectId } from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { resolveSidebarRouteReveal } from "../components/sidebar/routeReveal";
import { makeThreadFixture } from "../test-fixtures";

const elsewhere = makeThreadFixture({ projectId: ProjectId.make("project-other") });
const key = "environment-test:thread-test";

describe("the chosen projects, when a chat of another project is opened", () => {
  // One sidebar, as it is drawn again and again.
  const sidebar = () => {
    const reveal = { observedKey: null, pendingKey: null };
    return (routeKey: string, waits: boolean) =>
      resolveSidebarRouteReveal({
        reveal,
        routeKey,
        routeKeyInPlace: false,
        isSearching: false,
        scopedProjectKeys: new Set(["environment-test:project-scoped"]),
        delegatedUnderParent: new Set(),
        findThread: (wanted) => (wanted === key ? elsewhere : undefined),
        isShownOutsideScope: () => waits,
      }).widensScope;
  };

  it("give way when it does not wait", () => {
    expect(sidebar()(key, false)).toBe(true);
  });

  it("stay when it waits, also when it is answered before its row was seen", () => {
    const widens = sidebar();
    expect(widens(key, true)).toBe(false);
    expect(widens(key, false)).toBe(false);
  });

  it("give way when it is opened again later", () => {
    const widens = sidebar();
    expect(widens(key, true)).toBe(false);
    expect(widens("environment-test:another", false)).toBe(false);
    expect(widens(key, false)).toBe(true);
  });
});
