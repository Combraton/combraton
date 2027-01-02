// Formulas in an agent's words, for a person who turned them on: none is higher than the page.
import "../index.css";

import { DEFAULT_CLIENT_SETTINGS } from "@combraton-base/contracts";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { __setClientSettingsForTests } from "../hooks/useSettings";
import AgentText from "./AgentText";

/** Formulas are off by default. */
function withFormulas() {
  __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, mathRenderingEnabled: true });
  return { [Symbol.dispose]: () => __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS) };
}

const formulas = () => [...document.querySelectorAll<HTMLElement>("[data-markdown-math]")];

const huge = "\\rule{300em}{300em}";

it.each([
  ["a line of its own", `$$\n${huge}\n$$`],
  ["the middle of a sentence", `It is $${huge}$ high.`],
  ["a table", `| Size |\n| --- |\n| $${huge}$ |`],
])("keeps a huge formula lower than the page, and lets it scroll: in %s", async (_where, text) => {
  using _on = withFormulas();
  await using _screen = await render(<AgentText text={text} />);
  await expect.poll(formulas).toHaveLength(1);
  const [box] = formulas();
  expect(box!.getBoundingClientRect().height).toBeLessThan(window.innerHeight * 0.7);
  expect(box!.scrollHeight).toBeGreaterThan(1000);
  box!.scrollTop = 500;
  expect(box!.scrollTop).toBe(500);
});

it("leaves a usual formula as it is, without a way to scroll in it", async () => {
  using _on = withFormulas();
  const usual = [
    "\\frac{1}{2}",
    "\\hat{y}_i",
    "\\sum_{i=1}^{n} (y_i - \\hat{y}_i)^2",
    "\\int_0^\\infty e^{-x^2} dx",
    "\\begin{pmatrix} a & b \\\\ c & d \\\\ e & f \\end{pmatrix}",
  ];
  const text = usual.map((tex) => `With $${tex}$ in it.\n\n$$\n${tex}\n$$`).join("\n\n");
  await using _screen = await render(<AgentText text={text} />);
  await expect.poll(formulas).toHaveLength(2 * usual.length);
  for (const box of formulas()) {
    expect([box.dataset.markdownCopy, box.scrollHeight]).toEqual([
      box.dataset.markdownCopy,
      box.clientHeight,
    ]);
  }
});
