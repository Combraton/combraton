// The words of an agent on a page that opens by itself: they are drawn, and nothing in them acts.
import "../index.css";

import type { OwnNames } from "@combraton/web";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import AgentText from "./AgentText";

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
