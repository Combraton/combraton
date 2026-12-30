import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { calls } from "./views/index.ts";
import {
  beganChat,
  isMessageOf,
  isWorkflowChat,
  messageIdsOf,
  withDrawingCame,
  withWordsOfPerson,
  wordsOfLater,
  wordsOfPerson,
} from "./workflow-chat.ts";

describe("a question to the whole workflow", () => {
  it("comes with an id only in the form of a uuid, or without one from an older page", () => {
    const takes = Schema.is(calls.askWorkflow.input);
    const question = { workId: "work-1", words: "Is it done?", by: null };
    const questionId = "0b0f3c1e-7d2a-4c55-9a53-6f1f0c9d1a01";
    expect([question, { ...question, questionId }].map((one) => takes(one))).toEqual([true, true]);
    for (const wrong of ["", "first", `${questionId}:x`, "workflow-chat:1"]) {
      expect(takes({ ...question, questionId: wrong }), wrong).toBe(false);
    }
  });
});

describe("the message with a question", () => {
  it("is known by the id of the question, whether it began the chat or came later", () => {
    const { first, later } = messageIdsOf("workflow-chat:1", "a");
    expect([first, later].map((id) => isMessageOf(id, "a"))).toEqual([true, true]);
    expect([first, later].map((id) => isMessageOf(id, "b"))).toEqual([false, false]);
  });
});

describe("the first message in the chat about a workflow", () => {
  it("gives back only what the person wrote", () => {
    const told = "You answer a person.\n\nThe goal:\n> # What the person writes\n> nothing";
    expect(withWordsOfPerson(told, "Why?\n\nAnd when?")).toBe(
      `${told}\n\n# What the person writes\n\nWhy?\n\nAnd when?`,
    );
    expect(wordsOfPerson(withWordsOfPerson(told, "Why?\n\nAnd when?"))).toBe("Why?\n\nAnd when?");
    expect(wordsOfPerson("Only my words")).toBe("Only my words");
  });

  it("cuts of a later message only what we told, and never the person's own words", () => {
    const told = withDrawingCame("And now?");
    expect(told).toContain("The drawing of this work is there now.");
    expect(wordsOfLater(told)).toBe("And now?");
    const own = "My notes:\n\n# What the person writes\n\nnothing";
    expect(wordsOfLater(own)).toBe(own);
  });

  it("is known by its id alone", () => {
    expect(isWorkflowChat("workflow-chat:1")).toBe(true);
    expect(isWorkflowChat("chat-of-a-step")).toBe(false);
  });

  it("is known among the messages, also from before questions had ids", () => {
    const chatId = "workflow-chat:1";
    const { first, later } = messageIdsOf(chatId, "a");
    expect([first, chatId].map((id) => beganChat(chatId, id))).toEqual([true, true]);
    const others = [later, messageIdsOf("workflow-chat:12", "a").first, "from the page"];
    expect(others.map((id) => beganChat(chatId, id))).toEqual([false, false, false]);
  });
});
