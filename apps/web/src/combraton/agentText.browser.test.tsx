// The words of an agent on a page that opens by itself: they are drawn, and nothing in them acts.
import "../index.css";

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
