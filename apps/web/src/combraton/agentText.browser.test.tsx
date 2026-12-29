// The words of an agent on a page that opens by itself: they are drawn, and nothing in them acts.
import "../index.css";

import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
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
