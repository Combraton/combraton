import { describe, expect, it } from "vite-plus/test";

import { namesIn } from "./names.ts";

const steps = ["Read the order code", "Mend it", "Mend it again", "Build", "Tests (a+b)* [x]"];
const cut = (text: string, names = steps, isBold = false) =>
  namesIn(text, names, isBold).map(({ at, length }) => text.slice(at, at + length));

describe("the names of steps in an answer", () => {
  it("are found with their quotes, more than one in a text", () => {
    expect(cut("First Read the order code, then “Mend it”.")).toEqual([
      "Read the order code",
      "“Mend it”",
    ]);
    expect(cut("\"Build\" waits, and 'Mend it' too")).toEqual(['"Build"', "'Mend it'"]);
  });

  it("are the longer one where a name stands inside another one", () => {
    expect(cut("Mend it again is next")).toEqual(["Mend it again"]);
    expect(cut("“Mend it again” is next, not “Mend it”")).toEqual(["“Mend it again”", "“Mend it”"]);
    expect(cut("“Mend it later” was taken out")).toEqual([]);
    expect(cut("“Do not Mend it”")).toEqual([]);
  });

  it("are only whole words, written as in the drawing", () => {
    expect(cut("Mend items. mend it. Remend it")).toEqual([]);
  });

  it("of one word count only when they stand out", () => {
    expect(cut("Build it first")).toEqual([]);
    expect(cut("Build", steps, true)).toEqual(["Build"]);
    expect(cut("Build it first", steps, true)).toEqual([]);
  });

  it("can hold signs that mean something in a search pattern", () => {
    expect(cut("See Tests (a+b)* [x] now, not Tests aab x")).toEqual(["Tests (a+b)* [x]"]);
  });

  it("lead nowhere when two steps have the same name, or none has it", () => {
    expect(cut("“Mend it” and “Look at it”", ["Mend it", "Mend it"])).toEqual([]);
  });
});
