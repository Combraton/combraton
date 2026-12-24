import { describe, expect, it } from "@effect/vitest";

import { replaceUnseen } from "./index.ts";

const writtenOut = (text: string, anySpace = false) =>
  replaceUnseen(
    text,
    { anySpace },
    (sign) => `<${(sign.codePointAt(0) ?? 0).toString(16).toUpperCase()}>`,
  );

describe("replacing the signs that nobody can see", () => {
  it.each([
    ["a sign that turns the direction", "a\u202eb.ts", "a<202E>b.ts"],
    ["two in a row, each for itself", "a\u200b\u200bb", "a<200B><200B>b"],
    ["a sign above U+FFFF, as one", "a\u{e0041}b", "a<E0041>b"],
    ["a sign that controls a terminal", "\u001b[2Jx", "<1B>[2Jx"],
    ["a space of another width", "a\u00a0b", "a<A0>b"],
  ])("replaces %s", (_, text, expected) => {
    expect(writtenOut(text)).toBe(expected);
  });

  it.each([
    ["ordinary words, lines and tabs", "Mend it.\n\tThen go on: 1 > 0 $1 $&"],
    ["emoji", "👩‍💻 ⚠️ 1️⃣ 👍🏽"],
    ["joiners inside a word", "می‌خواهم क्‍ष"],
  ])("leaves %s as they are", (_, text) => {
    expect(writtenOut(text)).toBe(text);
  });

  it("leaves every kind of space when they are fine", () => {
    expect(writtenOut("a\u00a0b\r\nc\u2028d\u200b", true)).toBe("a\u00a0b\r\nc\u2028d<200B>");
  });

  it("deletes them when there is nothing instead", () => {
    expect(replaceUnseen("npm\u200b test\u202e", { anySpace: false }, () => "")).toBe("npm test");
  });
});
