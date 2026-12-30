// When the page may believe the app's record of a workflow's chat.
import { describe, expect, it } from "vite-plus/test";

import { askChatOf, type KnownChat } from "./askChatOf";

/** A chat without a word in it, as the app knows it while it is in this state. */
const chatThatIs = (status: KnownChat["status"], isRead = true, hasFailed = false) =>
  askChatOf({
    chatId: "workflow-chat:1",
    status,
    hasFailed,
    record: isRead
      ? ({
          visibleTurnItems: [],
          messages: [],
          runs: [],
          thread: { modelSelection: { instanceId: "codex", model: "gpt-6-sol" } },
        } as unknown as KnownChat["record"])
      : null,
    providers: [],
    earlier: null,
    stop: async () => undefined,
  });

describe("the chat about a workflow", () => {
  it.each(["empty", "cached", "synchronizing"] as const)(
    "can lack what came while the connection was lost: %s",
    (status) => {
      expect(chatThatIs(status)).toMatchObject({ isLoaded: true, isUpToDate: false });
    },
  );

  it("is up to date once the server has sent all of it", () => {
    expect(chatThatIs("live")).toMatchObject({ isLoaded: true, isUpToDate: true });
    expect(chatThatIs("live", false)).toMatchObject({ isLoaded: false, isUpToDate: false });
  });

  it("says that it could not be read, until it can be read again", () => {
    expect(chatThatIs("cached", true, true)).toMatchObject({ isUpToDate: false, hasFailed: true });
    expect(chatThatIs("empty", false, true)).toMatchObject({ isLoaded: false, hasFailed: true });
    expect(chatThatIs("synchronizing")).toMatchObject({ hasFailed: false });
    expect(chatThatIs("live", true, true)).toMatchObject({ isUpToDate: true, hasFailed: false });
  });

  it("is none any more when it was deleted", () => {
    expect(chatThatIs("deleted")).toBeNull();
  });
});
