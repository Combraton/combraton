import { describe, expect, it } from "vite-plus/test";

import { answerWords, belowChatWords, listedOf } from "./chat-words.ts";
import { noNumbers } from "./file-words.ts";

// Without a zone, so it is the clock of whoever runs this.
const now = Date.parse("2026-03-17T15:00:00");

describe("the words about the files of a chat", () => {
  it("name the answer by the message before it, and else by its own end", () => {
    const endedAt = "2026-03-17T09:58:00";
    const askedAt = "2026-03-17T09:52:00";
    expect(answerWords({ askedAt, endedAt }, now)).toBe("after your message at 09:52");
    expect(answerWords({ askedAt: null, endedAt }, now)).toBe("in the answer that ended at 09:58");
    const before = "2026-03-16T09:52:00";
    expect(answerWords({ askedAt: before, endedAt }, now)).toBe(
      "after your message yesterday at 09:52",
    );
  });

  it("leave out a time that cannot be read", () => {
    const endedAt = "2026-03-17T09:58:00";
    expect(answerWords({ askedAt: "soon", endedAt }, now)).toBe("after your message");
    expect(answerWords({ askedAt: null, endedAt: "" }, now)).toBe("in an answer");
  });

  it("count a file once, and tell how many are not listed", () => {
    const file = { path: "a.ts", added: 2, removed: 1, isElsewhere: false };
    const answer = { askedAt: null, endedAt: "", added: 2, removed: 1, files: [file] };
    const { files, ...sums } = listedOf([
      { ...answer, answerId: "2", count: 1 },
      { ...answer, answerId: "1", count: 5 },
    ]);
    expect(files.map(({ id }) => id)).toEqual(["2 a.ts", "1 a.ts"]);
    expect(sums).toEqual({ count: 1, unlisted: 4, added: 4, removed: 2 });
  });

  it("know a picture by its name, where the app counts no lines", () => {
    const none = { added: 0, removed: 0, isElsewhere: false };
    const files = [
      { ...none, path: "boat.png" },
      { ...none, path: "empty.txt" },
    ];
    const answer = { answerId: "1", askedAt: null, endedAt: "", count: 2, ...none, files };
    expect(listedOf([answer]).files.map(noNumbers)).toEqual(["Picture", null]);
  });

  it("say below the list what is not in it", () => {
    expect(belowChatWords({ unlisted: 1, isWorking: true })).toMatch(
      /^1 more file changed and cannot be listed here\. What the agent changes now comes here/,
    );
    expect(belowChatWords({ unlisted: 0, isWorking: false })).toMatch(/^Files that git ignores/);
  });
});
