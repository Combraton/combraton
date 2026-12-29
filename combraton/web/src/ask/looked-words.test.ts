import { describe, expect, it } from "vite-plus/test";

import { lookedWords } from "./looked-words.ts";

const names: Readonly<Record<string, string>> = {
  read: "Read the code",
  errors: "Look at the errors",
  build: "Build it",
  review: "Review it",
};
const nameOf = (stepId: string) => names[stepId];
const chat = (stepId: string | null) => ({ what: "chat", stepId }) as const;
const step = (stepId: string) => ({ what: "step", stepId }) as const;

describe("what an answer says that it looked at", () => {
  it("is nothing when the agent asked for nothing", () => {
    expect(lookedWords([], nameOf)).toBeNull();
  });

  it("names each thing once, also when it came in parts", () => {
    const all = [{ what: "state" }, chat("read"), chat("read"), { what: "drawing" }] as const;
    expect(lookedWords(all, nameOf)).toBe(
      "It looked at where the work is, the drawing and the chat of “Read the code”.",
    );
    expect(lookedWords([step("build"), chat("read"), chat("errors")], nameOf)).toBe(
      "It looked at what came out of “Build it” and the chats of “Read the code” and “Look at the errors”.",
    );
  });

  it("counts the steps when they are many", () => {
    const all = [chat("read"), chat("errors"), chat("build"), chat("review")];
    expect(lookedWords(all, nameOf)).toBe("It looked at the chats of 4 steps.");
  });

  it("says nothing of a step that is not in the drawing, because it may never have been", () => {
    expect(lookedWords([chat("Read the code"), step("nowhere")], nameOf)).toBeNull();
    expect(lookedWords([step("nowhere"), chat("read")], nameOf)).toBe(
      "It looked at the chat of “Read the code”.",
    );
  });

  it("knows the chat of the agent that drew", () => {
    expect(lookedWords([chat(null)], nameOf)).toBe("It looked at the chat of the agent that drew.");
  });
});
