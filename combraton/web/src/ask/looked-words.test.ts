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
      "It looked at the step “Build it” and the chats of “Read the code” and “Look at the errors”.",
    );
  });

  it("claims no result of a step, because it can have looked before the step began", () => {
    expect(lookedWords([step("build")], nameOf)).toBe("It looked at the step “Build it”.");
    expect(lookedWords([step("build"), step("read")], nameOf)).toBe(
      "It looked at the steps “Build it” and “Read the code”.",
    );
    const all = ["read", "errors", "build", "review"].map(step);
    expect(lookedWords(all, nameOf)).toBe("It looked at 4 steps.");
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

  it("names each file once, and counts them when they are many", () => {
    const file = (path: string) => ({ what: "file", path }) as const;
    const [a, b] = [file("src/login.ts"), file("README.md")];
    expect(lookedWords([a, a], nameOf)).toBe("It looked at the file “src/login.ts”.");
    expect(lookedWords([chat("read"), a, b], nameOf)).toBe(
      "It looked at the chat of “Read the code” and the files “src/login.ts” and “README.md”.",
    );
    expect(lookedWords([a, b, file("a.ts"), file("b.ts")], nameOf)).toBe("It looked at 4 files.");
  });

  it("does not say whether it was a file or a folder when nobody knows", () => {
    const place = (path: string | null) => ({ what: "place", path }) as const;
    expect(lookedWords([place(null), place("src"), place("src/a.ts")], nameOf)).toBe(
      "It looked at the top folder of the project, “src” and “src/a.ts”.",
    );
    expect(lookedWords(["a", "b", "c", "d"].map(place), nameOf)).toBe(
      "It looked at 4 files or folders.",
    );
  });

  it("hides keys and hidden signs in a path, and keeps the end of a long one", () => {
    const words = (path: string) => lookedWords([{ what: "file", path }], nameOf);
    const key = `sk-ant-api03-${"aB3dE5fG7h".repeat(5)}`;
    expect(words(`notes/${key}.txt`)).not.toContain("aB3dE5fG7h");
    expect(words("a\u202Eb.ts")).toBe("It looked at the file “a<U+202E>b.ts”.");
    expect(words(`${"deep/".repeat(40)}login.ts`)).toBe(
      `It looked at the file “…/${"deep/".repeat(10)}login.ts”.`,
    );
  });

  it("knows the chat of the agent that drew", () => {
    expect(lookedWords([chat(null)], nameOf)).toBe("It looked at the chat of the agent that drew.");
  });
});
