// What a page is shown of the output of a command: the end of it, as a terminal shows it, without keys.
import { describe, expect, it } from "vite-plus/test";

import { lastLines } from "../src/last-lines.ts";

// Put together here, so that no file of ours holds anything that looks like a real key.
const value = "Zq7Vn2Kd";
const key = ["sk", "ant", `${value}abcdefghijklmnopqrstuvwx`].join("-");

const whole = (text: string) => lastLines({ text, isCut: false, goesOn: false });
const atWork = (text: string) => lastLines({ text, isCut: false, goesOn: true });
const torn = (text: string) => lastLines({ text, isCut: true, goesOn: false });
const bytesOf = (text: string) => new TextEncoder().encode(text).length;

describe("the signs of a terminal", () => {
  it.each([
    ["colours", "\u001b[1;31mFAIL\u001b[0m a.ts\n", "FAIL a.ts\n"],
    ["a title and a bell", "\u001b]0;npm test\u0007a\u0007b\n", "ab\n"],
    ["a cursor that goes away", "\u001b[?25lone\u001b[?25h\n", "one\n"],
    ["lines of Windows", "one\r\ntwo\r\n", "one\ntwo\n"],
    ["a progress bar", "10%\r20%\r100%\nnext\n", "100%\nnext\n"],
    ["a bar that ends each time with the sign", "10%\r100%\r", "100%"],
    ["a shorter text over a longer one", "Loading all of it\rDone\n", "Done\n"],
    ["a line that is written again", "one\ntwo\n\u001b[1A\u001b[2Kthree\n", "one\nthree\n"],
  ])("do not reach the page: %s", (_what, text, left) => {
    expect(whole(text)).toEqual({ text: left, isCut: false });
  });
});

describe("keys", () => {
  it.each([
    ["a named one", `PASSWORD=${value}\nok\n`, "PASSWORD=[hidden]\nok\n"],
    ["one that looks like a key", `Use ${key} here\n`, "Use [hidden] here\n"],
    [
      "one with colours in it",
      `PASS\u001b[1mWORD=${value.slice(0, 3)}\u001b[0m${value.slice(3)}\n`,
      "PASSWORD=[hidden]\n",
    ],
    ["one that is written over in part", `PASSWORD=${value}\rDone\n`, "Done\n"],
  ])("are hidden: %s", (_what, text, left) => {
    expect(whole(text).text).toBe(left);
  });

  it("are not shown in part while the second half has not come yet", () => {
    for (let end = 1; end <= key.length; end += 1) {
      const { text } = atWork(`ok\nUse ${key.slice(0, end)}`);
      expect(text.length, text).toBeLessThan("ok\nUse ".length + 8);
    }
    expect(atWork(`ok\nUse ${key.slice(0, 20)}`).text).toBe("ok\nUse …");
    expect(atWork(`ok\nUse ${key} here`).text).toBe("ok\nUse [hidden] here");
  });

  it.each([
    ["in quotes", 'PASSWORD="', '"', "PASSWORD="],
    ["in single quotes", "Set password: '", "'", "Set password: "],
    ["in JSON", '{"password": "', '"}', '{"password": "'],
    ["in JSON inside a string", '{\\"password\\": \\"', '\\"}', '{\\"password\\": '],
    ["of an option", 'mysql -p "', '"', "mysql -p "],
    ["in a tag", "<password>", "</password>", "<password>"],
  ])("with spaces are not shown in part either: %s", (_what, before, after, left) => {
    const words = "correct horse battery staple";
    for (let end = 1; end <= words.length; end += 1) {
      const { text } = atWork(`ok\n${before}${words.slice(0, end)}`);
      expect(text.startsWith("ok\n"), text).toBe(true);
      expect(text).not.toMatch(/horse|batt|stap/);
    }
    const { text } = atWork(`ok\n${before}${words.slice(0, 20)}`);
    expect(text.replace(/"?\[hidden\]$/, ""), text).toBe(`ok\n${left}`.replace(/"$/, ""));
    expect(atWork(`ok\n${before}${words}${after} done `).text).not.toContain("horse");
  });

  it("in a tag stay hidden over two line breaks, and a word in < > hides no more than that", () => {
    const words = "correct horse";
    expect(atWork(`<password>${words}\n`).text).toBe("<password>[hidden]");
    expect(atWork(`<password>\n  ${words}\n`).text).toBe("<password>[hidden]");
    expect(atWork("Usage: login <password>\none two\nthree four\nfive six\n").text).toBe(
      "Usage: login <password>\none two\nthree four\nfive six\n",
    );
    expect(whole("Usage: login <password>\none two\n").text).toContain("one two");
  });

  it("do not take other words in quotes with them", () => {
    const line = 'expected "the list of birds';
    expect(atWork(`${line} to be`).text).toBe(`${line} to be`);
    expect(atWork('PASSWORD="a b" ok "and more').text).toBe('PASSWORD="[hidden]" ok "and more');
  });

  it("are not shown in part when their beginning is lost", () => {
    expect(torn(`${key.slice(12)} a b\nnext\n`)).toEqual({ text: "next\n", isCut: true });
    expect(torn(`${key.slice(12)} the rest`)).toEqual({ text: "the rest", isCut: true });
    expect(torn(key.slice(12))).toEqual({ text: "…", isCut: true });
  });

  it("of many lines are hidden also when they began before the lines that are shown", () => {
    const [begin, end] = ["BEGIN", "END"].map((word) =>
      ["-----", word, " PRIVATE KEY-----"].join(""),
    );
    const inside = Array.from({ length: 30 }, () => "Zq/Vn+Kd/abc+defg").join("\n");
    const text = whole(`${begin}\n${inside}\n${end}\n${"ok\n".repeat(185)}`).text;
    expect(text).not.toContain("Vn+Kd");
    expect(text.endsWith("ok\nok\n")).toBe(true);
  });

  it("are hidden before the text is cut, wherever the cut falls", () => {
    for (let after = 65_536 - key.length - 4; after < 65_536 + 4; after += 5) {
      const { text } = whole(`${key} ${"word ".repeat(after / 5)}`);
      for (let at = 7; at + 6 < key.length; at += 1) {
        expect(text).not.toContain(key.slice(at, at + 6));
      }
    }
  });
});

describe("how much is shown", () => {
  it("is the last 200 lines", () => {
    const lines = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, index) => `line ${from + index}\n`).join("");
    expect(whole(lines(1, 200))).toEqual({ text: lines(1, 200), isCut: false });
    expect(whole(lines(1, 100_000))).toEqual({ text: lines(99_801, 100_000), isCut: true });
    expect(whole(`${lines(1, 200)}the last`).text).toBe(`${lines(2, 200)}the last`);
  });

  it("is at most 64 KB, and no letter is broken", () => {
    const { text, isCut } = whole(`${"é ".repeat(60_000)}\n`);
    expect(isCut).toBe(true);
    expect(bytesOf(text)).toBeLessThanOrEqual(65_536);
    expect(bytesOf(text)).toBeGreaterThan(65_000);
    expect(text).not.toContain("\uFFFD");
  });

  it("is the end of a line of 1 MB that has no end yet", () => {
    const { text, isCut } = atWork(`${"some words ".repeat(100_000)}and the last`);
    expect(isCut).toBe(true);
    expect(bytesOf(text)).toBeLessThanOrEqual(65_536);
    expect(text.endsWith("some words and the last")).toBe(true);
  });

  it("is all of the dots that a test program prints", () => {
    expect(atWork("...........").text).toBe("...........");
    expect(atWork("done 45%").text).toBe("done 45%");
  });

  it("is nothing for a command that has printed nothing", () => {
    expect(atWork("")).toEqual({ text: "", isCut: false });
  });
});

it.each([
  "a",
  "a ",
  ".",
  "/",
  "=",
  "a=",
  "\n",
  "\r",
  "a\r",
  "\b",
  "a\b",
  "\u001b",
  "\u001b[1A",
  "\u001b[31m",
  "\u001b]",
])("takes no longer than the text is long, also for %j", (piece) => {
  const text = piece.repeat(Math.ceil(262_144 / piece.length));
  for (const isCut of [true, false]) {
    expect(bytesOf(lastLines({ text, isCut, goesOn: true }).text)).toBeLessThanOrEqual(65_536);
  }
});
