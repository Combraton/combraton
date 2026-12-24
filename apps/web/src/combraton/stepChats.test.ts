import { EnvironmentId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";

import type { PlacedRow } from "./sidebarRows";
import { isStepChat } from "./stepChats";

const here = EnvironmentId.make("server-1");
const chats = [
  { stepId: "build", name: "Build", chatId: "chat-of-step" },
  { stepId: "look", name: "Look", chatId: "chat-it-began-in" },
  { stepId: null, name: "Drawing", chatId: "chat-that-drew" },
];
const placed = [{ environmentId: here, row: { chats } }] as unknown as readonly PlacedRow[];
const of = (id: string, createdBy: "system" | "user", environmentId = here) =>
  isStepChat(() => placed, environmentId, { id, createdBy });

describe("a chat the app's own notices leave out", () => {
  it("is one that a workflow started for a step, whatever happened to it", () => {
    expect(of("chat-of-step", "system")).toBe(true);
  });

  it("is not the person's own chat, the chat that drew, or a chat of another server", () => {
    expect(of("chat-it-began-in", "user")).toBe(false);
    expect(of("chat-that-drew", "system")).toBe(false);
    expect(of("another-chat", "system")).toBe(false);
    expect(of("chat-of-step", "system", EnvironmentId.make("server-2"))).toBe(false);
  });
});
