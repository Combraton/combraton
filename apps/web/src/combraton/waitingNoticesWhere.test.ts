import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import { whereThePersonIs } from "./waitingNoticesWhere";

const environmentId = EnvironmentId.make("here");
const threadId = ThreadId.make("chat-1");
const route = { environmentId, workId: "work-1" };

const main = (visibilityState: DocumentVisibilityState, focused: boolean) => ({
  visibilityState,
  hasFocus: () => focused,
});
const popout = (focused: boolean) => ({
  threadRef: { environmentId, threadId },
  window: { document: { hasFocus: () => focused } },
});

describe("where the person is", () => {
  it.each([
    ["visible", true, true],
    ["visible", false, false],
    ["hidden", true, false],
  ] as const)("in a %s window with focus %s is in front: %s", (visibility, focused, inFront) => {
    expect(whereThePersonIs(main(visibility, focused), route, [popout(false)])).toEqual({
      inFront,
      page: route,
    });
  });

  // Also when the main window is closed: the chat in front is what the person looks at.
  it("is the chat of a pop-out that has the keyboard", () => {
    expect(whereThePersonIs(main("hidden", false), route, [popout(true)])).toEqual({
      inFront: true,
      page: { environmentId, threadId },
    });
  });
});
