import { expect, it } from "vite-plus/test";

import { chat, loaded } from "./fixtures/logExamples";
import { nextToOpen } from "./useLogChats";

const closed = (stepId: string, from: number) =>
  loaded(chat(stepId, from), [], { state: "closed" });
const all = () => true;

it("loads the newest chat that is wanted, and only one at a time", () => {
  const chats = [closed("a", 1), closed("c", 3), closed("b", 2)];
  expect(nextToOpen(chats, all)).toBe("chat-c");
  expect(nextToOpen(chats, (chatId) => chatId !== "chat-c")).toBe("chat-b");
  expect(nextToOpen(chats, () => false)).toBeNull();
  const onItsWay = loaded(chat("d", 4), [], { state: "loading" });
  expect(nextToOpen([...chats, onItsWay], all)).toBeNull();
  const failed = loaded(chat("d", 4), [], { state: "failed" });
  expect(nextToOpen([...chats, failed], all)).toBe("chat-c");
});
