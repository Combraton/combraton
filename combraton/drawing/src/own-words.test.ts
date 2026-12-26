import { describe, expect, it } from "@effect/vitest";

import { answerInWords, areApart, ownWordsGoOn } from "./own-words.ts";

const drawn = [
  { say: "Yes", then: "continue" },
  { say: "Stop here", then: "end" },
] as const;
const offered = [{ say: "6 hours (Recommended)" }, { say: "1 hour." }];

describe("words that are the same as a ready answer", () => {
  it.each([
    [drawn, "Stop here", 1],
    [drawn, "  stop   HERE. ", 1],
    [drawn, "yes", 0],
    [offered, "6 Hours", 0],
    [offered, "6 hours (recommended)", 0],
    [offered, "1 hour", 1],
  ] as const)("are that answer: %#", (answers, words, index) => {
    expect(answerInWords(answers, words)).toBe(index);
  });

  it.each(["Stop here please", "Do not stop here", "", " . "])("are not it: “%s”", (words) => {
    expect(answerInWords(drawn, words)).toBeNull();
  });
});

describe("two answers", () => {
  it("are apart only when a person can tell what is shown of them apart", () => {
    expect(areApart(["6 hours", "24 hours"])).toBe(true);
    expect(areApart(["6 hours", "6 hours (Recommended)"])).toBe(false);
    expect(areApart(["Yes", "yes."])).toBe(false);
  });
});

describe("what own words do", () => {
  it("is said with the real words of the answer that ends the work", () => {
    expect(ownWordsGoOn(drawn)).toBe(
      "The work goes on with your words. To end it, use “Stop here”.",
    );
    const two = [...drawn, { say: "Give\nup", then: "end" }] as const;
    expect(ownWordsGoOn(two)).toMatch(/use “Stop here” or “Give up”\.$/);
  });

  it("is not said where no answer ends it, or where all do", () => {
    expect(ownWordsGoOn([drawn[0], { say: "No", then: "continue" }])).toBeNull();
    expect(ownWordsGoOn([drawn[1], { say: "Keep it", then: "end" }])).toBeNull();
  });
});
