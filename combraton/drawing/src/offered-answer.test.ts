import { describe, expect, it } from "vite-plus/test";

import { offeredWords } from "./offered-answer.ts";

describe("the words on the button of an offered answer", () => {
  it.each([
    ["6 hours", "6 hours", false],
    ["6 hours (Recommended)", "6 hours", true],
    ["6 hours (recommended) ", "6 hours", true],
    ["(Recommended)", "(Recommended)", false],
    ["Not (Recommended) here", "Not (Recommended) here", false],
    ["rm\u202E now", "rm<U+202E> now", false],
  ])("are for '%s'", (say, words, isSuggested) => {
    expect(offeredWords(say)).toEqual({ words, isSuggested });
  });
});
