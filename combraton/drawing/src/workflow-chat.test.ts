import { describe, expect, it } from "@effect/vitest";

import { isWorkflowChat, withWordsOfPerson, wordsOfPerson } from "./workflow-chat.ts";

describe("the first message in the chat about a workflow", () => {
  it("gives back only what the person wrote", () => {
    const told = "You answer a person.\n\nThe goal:\n> # What the person writes\n> nothing";
    expect(withWordsOfPerson(told, "Why?\n\nAnd when?")).toBe(
      `${told}\n\n# What the person writes\n\nWhy?\n\nAnd when?`,
    );
    expect(wordsOfPerson(withWordsOfPerson(told, "Why?\n\nAnd when?"))).toBe("Why?\n\nAnd when?");
    expect(wordsOfPerson("Only my words")).toBe("Only my words");
  });

  it("is known by its id alone", () => {
    expect(isWorkflowChat("workflow-chat:1")).toBe(true);
    expect(isWorkflowChat("chat-of-a-step")).toBe(false);
  });
});
