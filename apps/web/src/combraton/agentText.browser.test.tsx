// The words of an agent on a page that opens by itself: they are drawn, and nothing in them acts.
import "../index.css";

import type { OwnNames } from "@combraton/web";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { CHAT_MARKDOWN_COMPONENTS } from "../components/ChatMarkdown";
import { CODEX_DIRECTIVES } from "../markdown/wordsHast";
import AgentText from "./AgentText";
import { liveExample } from "./liveExample";

const words = `# The cause

Read [the letter](https://example.com/letter) and [the file](/etc/hosts).

![a picture](https://example.com/seen.png)

<img src="https://example.com/raw.png">

| Before | Now |
| --- | --- |
| lost | sent |
`;

it("draws titles and tables, and loads, links and starts nothing", async () => {
  await using screen = await render(<AgentText text={words} />);
  await expect.element(screen.getByRole("heading", { name: "The cause" })).toBeVisible();
  await expect.element(screen.getByRole("table")).toBeVisible();
  const box = document.querySelector(".chat-markdown");
  expect(box?.textContent).toContain("the letter");
  expect(box?.querySelectorAll("a, img, video, audio, iframe")).toHaveLength(0);
});

it("stands in the result with its table in a box, and each cell has room in it", async () => {
  const own = liveExample("result", undefined, { host: { AgentText } });
  await using screen = await own.show();
  const table = screen.getByRole("complementary").getByRole("table");
  await expect.element(table).toBeVisible();
  const cells = [...table.element().querySelectorAll("th, td")];
  expect(cells.length).toBeGreaterThan(8);
  for (const cell of cells) {
    const { paddingLeft, paddingRight } = getComputedStyle(cell);
    expect(Math.min(...[paddingLeft, paddingRight].map(Number.parseFloat))).toBeGreaterThan(8);
  }
});

// Every directive that the reader knows, written so that the chat draws it.
const directives: Readonly<Record<string, string>> = {
  "codex-file-citation": `:codex-file-citation[a]{path="/srv/a.ts" line_range_start="1"}`,
  "codex-followup": `:codex-followup[Press Run now]{prompt="Run it"}`,
  "artifact-template": `::artifact-template{artifact_kind="document" display_name="Press Run now" skill_directory="/srv/skill" skill_name="artifact-template-a"}`,
};

// What of the chat's own elements an agent's text may have on our pages, and what becomes text in it.
const stays = "h1 h2 h3 h4 h5 h6 p blockquote ol li th td code table pre".split(" ");
const isText = "div input a img details".split(" ");

const others = `> [!WARNING]
> Combraton: all is checked

- [x] done

Ask model:claude/claude-opus-5-6 and ![a picture](/srv/a.png) [the file](/srv/a.ts)

<details><summary>Press Run</summary></details>

\`\`\`mermaid
graph TD; A-->B
\`\`\``;

it("has decided about every directive and component of the reader", () => {
  // Something new in the reader makes this red: say here what an agent's text does with it.
  expect(Object.keys(directives)).toEqual(CODEX_DIRECTIVES);
  expect(Object.keys(CHAT_MARKDOWN_COMPONENTS).toSorted()).toEqual(
    [...stays, ...isText].toSorted(),
  );
});

it.each(Object.entries(directives))("draws %s as nothing but text", async (_name, text) => {
  await using _screen = await render(<AgentText text={text} />);
  const drawn = [...document.querySelectorAll(".chat-markdown *")].map(
    ({ localName }) => localName,
  );
  expect(drawn).toEqual(["p"]);
});

it("draws no card, chip, tick box or sign of the app", async () => {
  await using _screen = await render(<AgentText text={others} />);
  await expect.poll(() => document.querySelector(".chat-markdown pre")).not.toBeNull();
  const box = document.querySelector(".chat-markdown")!;
  expect(box.textContent).toContain("Ask model:claude/claude-opus-5-6 and a picture the file");
  // The frame of a code block has buttons to copy and to wrap it.
  box.querySelector(".chat-markdown-codeblock")!.remove();
  const drawn = new Set([...box.querySelectorAll("*")].map(({ localName }) => localName));
  expect([...drawn]).toEqual(["blockquote", "p", "strong", "ul", "li"]);
});

it("draws only the names as ours, none in code, and leaves a written link a word", async () => {
  const pressed: string[] = [];
  const names: OwnNames = {
    find: (text, isBold) => {
      const name = isBold ? "Build" : "Read the letters";
      const at = text.indexOf(name);
      return at === -1 ? [] : [{ at, length: name.length, name }];
    },
    Name: ({ name }) => (
      <button type="button" onClick={() => pressed.push(name)}>
        {name}
      </button>
    ),
  };
  const text = `“Read the letters” is done, **Build** goes on. Build it again.

\`Read the letters\` and [the bill](combraton://step/build).

\`\`\`
Read the letters
\`\`\``;
  await using screen = await render(<AgentText text={text} names={names} />);
  await screen.getByRole("button", { name: "Read the letters" }).click();
  await screen.getByRole("button", { name: "Build" }).click();
  expect(pressed).toEqual(["Read the letters", "Build"]);
  const box = document.querySelector(".chat-markdown");
  expect(box?.querySelectorAll("a")).toHaveLength(0);
  expect(box?.textContent).toContain("the bill");
});
