// Which contents are the small text of Git LFS, by what git writes about all of them in one answer.
import { expect, it } from "vite-plus/test";

import { lfsNamesIn } from "./folderContents.ts";

const small = `version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 41984\n`;
const whole = (name: string, text: string) => `${name} blob ${text.length}\n${text}\n`;

it("takes each content for its own name, also when one before it is gone", () => {
  const answer = [
    whole("one", small),
    "two missing\n",
    whole("three", "words\n"),
    whole("four", small),
    whole("five", ""),
    whole("six", small),
  ].join("");
  const names = ["one", "two", "three", "four", "five", "six"];
  expect([...lfsNamesIn(Buffer.from(answer), names)]).toEqual(["one", "four", "six"]);
});

it("ends where the answer of git ends", () => {
  expect([...lfsNamesIn(Buffer.from(whole("one", small)), ["one", "two"])]).toEqual(["one"]);
});
