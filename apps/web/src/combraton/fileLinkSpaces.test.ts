// An agent writes `[birds.mjs](/Volumes/Some Disk/birds.mjs)`. Markdown takes such a path only between
// `<` and `>`, so each case here must read like the same link written that way.
import type { Element, Root, RootContent } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vite-plus/test";
import { extractMarkdownLinkHrefs } from "@combraton-base/shared/markdownLinks";
import { chatMarkdownImageSources } from "@combraton-base/shared/markdownPipeline";
import { readAloudSpeech } from "@combraton-base/shared/read-aloud";
import { searchableMessageSegments } from "@combraton-base/shared/threadFindText";

import { resolveMarkdownFileLinkMeta } from "../markdown-links";
import { wordsHast } from "../markdown/wordsHast";

const tree = (markdown: string) =>
  wordsHast(markdown, {
    math: true,
    breaks: false,
    escapeHtml: false,
    insights: false,
    extensions: {},
  });
const html = (markdown: string) => toHtml(tree(markdown));
const links = (node: Root | RootContent): Element[] =>
  node.type === "element" && node.tagName === "a"
    ? [node]
    : "children" in node
      ? node.children.flatMap(links)
      : [];
const found = (text: string) =>
  searchableMessageSegments({ role: "assistant", text, streaming: false });

const answer =
  "There are 3 birds in [birds.mjs](/Volumes/Some Disk/project/birds.mjs): robin, wren and owl.";

describe("a link to a file whose path has a space", () => {
  it.each([
    ["[birds.mjs](/Volumes/Some Disk/project/birds.mjs)", "/Volumes/Some Disk/project/birds.mjs"],
    ["[a](/Volumes/Some Disk/project/birds.mjs:12)", "/Volumes/Some Disk/project/birds.mjs:12"],
    ["[a](/Volumes/Some Disk/birds.mjs#L3)", "/Volumes/Some Disk/birds.mjs#L3"],
    ["[a](/tmp/my notes.md)", "/tmp/my notes.md"],
    ["[a](~/My Birds/a.md)", "~/My Birds/a.md"],
    ["[a](file:///Volumes/Some Disk/a.md)", "file:///Volumes/Some Disk/a.md"],
    ["[a](C:/My Birds/a.md)", "C:/My Birds/a.md"],
    ["[a](C:\\My Birds\\a.md)", "C:\\My Birds\\a.md"],
    ["[the folder](/Volumes/Some Disk/project)", "/Volumes/Some Disk/project"],
    ["[a](/Volumes/Some Disk/birds (old)/a (1).md)", "/Volumes/Some Disk/birds (old)/a (1).md"],
    ["[a](/Volumes/Some%20Disk/my birds.md)", "/Volumes/Some%20Disk/my birds.md"],
    ["[a](/Volumes/Some Disk/R&D/Bob's birds.md)", "/Volumes/Some Disk/R&D/Bob's birds.md"],
    ["[a](/Volumes/Some Disk/__tests__/*b*.ts)", "/Volumes/Some Disk/__tests__/*b*.ts"],
    ["[a](/Volumes/Größe Disk/鳥 類/a.md)", "/Volumes/Größe Disk/鳥 類/a.md"],
    ["[**a** `b.md`](/Volumes/Some Disk/b.md)", "/Volumes/Some Disk/b.md"],
    ["- one\n  - [a](/Volumes/Some Disk/a.md), and", "/Volumes/Some Disk/a.md"],
    ["| a |\n| - |\n| [a](/Volumes/Some Disk/a.md) |", "/Volumes/Some Disk/a.md"],
    ["![birds](/Volumes/Some Disk/birds.png)", "/Volumes/Some Disk/birds.png"],
  ])("reads %j like the right link", (markdown, path) => {
    const right = markdown.replace(`(${path})`, `(<${path}>)`);
    expect(html(markdown)).toBe(html(right));
    expect(html(markdown)).toMatch(/<a href|<img/);
    expect(extractMarkdownLinkHrefs(markdown)).toEqual([path]);
    expect(chatMarkdownImageSources(markdown)).toEqual(chatMarkdownImageSources(right));
    expect(found(markdown)).toEqual(found(right));
  });

  it("keeps a title behind the path", () => {
    const right = '[a](</Volumes/Some Disk/a.md> "The birds")';
    expect(html('[a](/Volumes/Some Disk/a.md "The birds")')).toBe(html(right));
    expect(html("[a](/Volumes/Some Disk/a.md 'The birds' )")).toBe(html(right));
    expect(links(tree(right))).toHaveLength(1);
  });

  it("opens the same file and line as the right link", () => {
    const [link] = links(tree("See [a](/Volumes/Some Disk/birds.mjs:12)."));
    expect(resolveMarkdownFileLinkMeta(String(link?.properties.href))).toMatchObject({
      filePath: "/Volumes/Some Disk/birds.mjs",
      line: 12,
    });
  });

  it.each([
    "`[a](/Volumes/Some Disk/a.md)`",
    "```md\n[a](/Volumes/Some Disk/a.md)\n```",
    "    [a](/Volumes/Some Disk/a.md)",
    "\\[a](/Volumes/Some Disk/a.md)",
    "[a](https://example.com/some page.md)",
    "[a](//server/some share/a.md)",
    "[a](\\\\server\\some share\\a.md)",
    "[a](file://server/some share/a.md)",
    "[a](javascript:alert(1) /a b.md)",
    "[a](some folder/a.md)",
    "[a](/etc and /usr/lib)",
    "[a](/etc/hosts is the file to change)",
    "[a](/tmp/a.md and b.md)",
    "[a](/compact my notes.md)",
    "[a](/usr/bin/python3 -m venv .venv)",
    "[a](/usr/local/bin/node server.js)",
    "[a] (/Volumes/Some Disk/a.md)",
    "[a](/Volumes/Some Disk/a.md",
    "[a](/Volumes/Some\nDisk/a.md)",
    "[a](/Volumes/Some Disk/.../a.md)",
  ])("leaves %j as it is written", (markdown) => {
    const shown = (node: Root | RootContent): string =>
      "children" in node ? node.children.map(shown).join("") : "value" in node ? node.value : "";
    // A web address, or a path without a space, is a link in any text.
    expect(links(tree(markdown)).filter((link) => shown(link) === "a")).toEqual([]);
    // Only the marks of Markdown itself may be missing, never a character of the text.
    const written = markdown.replace(/^(`(?!`)|```md\n| {4})|`$|\n```$|\\(?=\[)/g, "");
    expect(shown(tree(markdown)).trim()).toBe(written.replaceAll("\\\\", "\\"));
  });

  it("becomes a link as soon as the answer has its last bracket", () => {
    const end = answer.indexOf("):") + 1;
    for (let length = 1; length <= answer.length; length++) {
      expect(links(tree(answer.slice(0, length)))).toHaveLength(length >= end ? 1 : 0);
    }
  });

  it("leaves a stand-in alone that the text itself holds", () => {
    const text = "\uE002 %EE%80%82 [a](/Volumes/Some Disk/a.md)";
    expect(html(text)).toBe(`<p dir="ltr">${text}</p>`);
  });

  it.each(["%EE%80%82", "%ee%80%82", "&#xE002;", "&#57346;"])(
    "opens no other file when a path holds %j",
    (sign) => {
      const other = `[b](/t${sign}m.md) and [c](https://example.com/${sign}x)`;
      expect(html(`${other} [a](/Volumes/Some Disk/a.md)`)).toContain(
        html(other).replace(/^<p[^>]*>|<\/p>$/g, ""),
      );
    },
  );

  it("keeps the place of every word", () => {
    const text = `Größe 🐦 ${answer}\n\nThen \`a\` and [b](/Volumes/Some Disk/b.md).`;
    const places = links(tree(text)).map((link) =>
      text.slice(link.position?.start.offset, link.position?.end.offset),
    );
    expect(places).toEqual([
      "[birds.mjs](/Volumes/Some Disk/project/birds.mjs)",
      "[b](/Volumes/Some Disk/b.md)",
    ]);
  });

  it("is found and read aloud by its name", () => {
    expect(found(answer)).toEqual(["There are 3 birds in birds.mjs: robin, wren and owl."]);
    const speech = readAloudSpeech(answer, true);
    expect(speech.text).toBe("There are 3 birds in birds.mjs: robin, wren and owl.");
    expect(speech.sources[speech.text.indexOf("robin")]).toBe(answer.indexOf("robin"));
  });

  it("takes a long line of links that never end", () => {
    expect(links(tree("[a](/a b ".repeat(20_000)))).toEqual([]);
  });
});
