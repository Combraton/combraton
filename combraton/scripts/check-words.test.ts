import { describe, expect, it } from "vite-plus/test";

import { checkWords, listOf, ourWords } from "./check-words.ts";
import { temporaryRepository } from "./testkit.ts";

describe("our word for a chat", () => {
  it.each([
    ["Rename thread", "Rename chat"],
    ["Threads", "Chats"],
    ["The thread's title", "The chat's title"],
    ["Open parent thread in this chat", "Open the parent chat here"],
    ["Copy", "Copy"],
    ["Threaded replies", "Threaded replies"],
    ["Copy thread ID", "Copy chat ID"],
    ["Thread ID: ", "Thread ID: "],
  ])("makes %s into %s", (text, ours) => {
    expect(ourWords(text)).toBe(ours);
  });

  it("leaves the old word findable in the words behind a search", () => {
    expect(ourWords("hide running threads sidebar")).toBe("hide running chats threads sidebar");
  });

  it("changes words only, and never the name of a blank or of a choice", () => {
    const sentences = {
      plain: "Pin thread",
      other: "Copy",
      blank: ["Stop ", ["threadTitle"]],
      many: [
        ["threads", "plural", { one: "1 thread", other: [["threads"], " threads"] }],
        { t: "b", i: 1, c: ["in this thread", { i: 2, v: "v" }] },
        { t: "Select", i: 3, d: { t: "s", b: { thread: "a thread" } } },
      ],
    };
    expect(listOf(sentences)).toEqual({
      plain: "Pin chat",
      many: [
        ["threads", "plural", { one: "1 chat", other: [["threads"], " chats"] }],
        { t: "b", i: 1, c: ["in this chat", { i: 2, v: "v" }] },
        { t: "Select", i: 3, d: { t: "s", b: { thread: "a chat" } } },
      ],
    });
  });
});

it("holds every sentence that counts, so that it is counted in English", () => {
  const files = [["n"], " ", ["n", "plural", { one: "file", other: "files" }]];
  const inside = [{ t: "b", i: 1, c: [["n", "selectordinal", { one: "st", other: "th" }]] }];
  const chosen = ["Sort by ", ["order", "select", { name: "name", other: "date" }]];
  expect(listOf({ files, inside, chosen })).toEqual({ files, inside });
});

it("finds a list that a new sentence made too short", () => {
  const { root, write } = temporaryRepository("words");
  write("apps/web/src/i18n/translations/en.json", '{ "a": "Pin thread" }');
  write("apps/web/src/combraton/englishWords.json", "{}");
  expect(checkWords(root)).toEqual([expect.stringContaining("Run this script with --write.")]);
  write("apps/web/src/combraton/englishWords.json", '{ "a": "Pin chat" }');
  expect(checkWords(root)).toEqual([]);
});
