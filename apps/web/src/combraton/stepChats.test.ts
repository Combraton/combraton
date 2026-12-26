import { EnvironmentId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import type { PlacedRow } from "./sidebarRows";
import { drawingWaits, isClosedChat, isStepChat } from "./stepChats";

const here = EnvironmentId.make("server-1");
const atWork = { state: "working", endedAt: null };
const ended = { state: "done", endedAt: "2026-12-24T10:00:00.000Z" };
const waiting = { state: "waiting", endedAt: null };
const chats = [
  { ...atWork, stepId: "build", name: "Build", chatId: "chat-of-step" },
  { ...atWork, stepId: "look", name: "Look", chatId: "chat-it-began-in" },
  { ...atWork, stepId: null, name: "Drawing", chatId: "chat-that-drew" },
  { ...ended, stepId: null, name: "Drawing", chatId: "chat-that-has-drawn" },
  { ...ended, stepId: "plan", name: "Plan", chatId: "chat-of-ended-step" },
  { ...waiting, stepId: "docs", name: "Docs", chatId: "chat-of-step-that-waits-again" },
  { ...atWork, state: "needsYou", stepId: "ask", name: "Ask", chatId: "chat-that-asks" },
];
const placed = [{ environmentId: here, row: { chats } }] as unknown as readonly PlacedRow[];
const of = (
  id: string,
  createdBy: "system" | "user",
  { environmentId = here, askedAt = "2026-12-24T09:00:00.000Z" } = {},
) => {
  const latestRunRequestedAt = DateTime.makeUnsafe(askedAt);
  return isStepChat(() => placed, environmentId, { id, createdBy, latestRunRequestedAt });
};

describe("a chat the app's own notices leave out", () => {
  it("is one that a workflow started for a step that is at work or needs the person", () => {
    expect(of("chat-of-step", "system")).toBe(true);
    expect(of("chat-of-step", "system", { askedAt: "2026-12-24T11:00:00.000Z" })).toBe(true);
  });

  it("is not the chat of a step that waits again, since the work went back", () => {
    expect(of("chat-of-step-that-waits-again", "system")).toBe(false);
    expect(of("chat-that-asks", "system")).toBe(true);
  });

  it("is not the chat of an ended step once the person writes there again", () => {
    expect(of("chat-of-ended-step", "system", { askedAt: "2026-12-24T10:05:00.000Z" })).toBe(false);
  });

  it("is still the step's for what the step itself asked for, however late it is heard", () => {
    expect(of("chat-of-ended-step", "system")).toBe(true);
  });

  it("is the chat that draws, until the person asks for something else there", () => {
    expect(of("chat-that-drew", "system")).toBe(true);
    expect(of("chat-that-has-drawn", "system")).toBe(true);
    const later = { askedAt: "2026-12-24T10:05:00.000Z" };
    expect(of("chat-that-has-drawn", "system", later)).toBe(false);
  });

  it("is not the person's own chat, or a chat of another server", () => {
    expect(of("chat-it-began-in", "user")).toBe(false);
    expect(of("another-chat", "system")).toBe(false);
    expect(of("chat-of-step", "system", { environmentId: EnvironmentId.make("server-2") })).toBe(
      false,
    );
  });
});

describe("a chat that cannot go on", () => {
  it("is one whose folder the person removed, on that server only", () => {
    const closed = (row: object, chatId: string, server = here) =>
      isClosedChat([{ environmentId: here, row }] as unknown as PlacedRow[], server, chatId);
    const row = { closedChatIds: ["chat-of-step"] };
    expect(closed(row, "chat-of-step")).toBe(true);
    expect(closed(row, "chat-that-drew")).toBe(false);
    expect(closed(row, "chat-of-step", EnvironmentId.make("server-2"))).toBe(false);
    // An older server does not say it.
    expect(closed({}, "chat-of-step")).toBe(false);
  });
});

describe("a chat whose message box suggests nothing", () => {
  const waits = (chatId: string, requests: number, server = here) => {
    const row = { chats, heldChatIds: ["chat-of-an-earlier-round"], requests };
    const rows = [{ environmentId: here, row }] as unknown as readonly PlacedRow[];
    return drawingWaits(rows, server, chatId);
  };

  it("belongs to a drawing on which a question waits, also when its own step ended", () => {
    expect(waits("chat-of-ended-step", 1)).toBe(true);
    expect(waits("chat-of-an-earlier-round", 1)).toBe(true);
  });

  it("suggests again once nothing waits, and was never quiet elsewhere", () => {
    expect(waits("chat-of-ended-step", 0)).toBe(false);
    expect(waits("another-chat", 1)).toBe(false);
    expect(waits("chat-of-ended-step", 1, EnvironmentId.make("server-2"))).toBe(false);
  });
});
