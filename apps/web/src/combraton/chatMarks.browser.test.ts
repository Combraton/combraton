// Marking the words that were found, where thousands of them stand in one output.
import "../index.css";

import { expect, it, vi } from "vite-plus/test";

import { markWords } from "./chatMarks";

const hits = 1000;

/** A line of the chat with an output in it that is all in view, or all but its first line cut off. */
function chatWith(look: string) {
  const container = document.createElement("div");
  container.innerHTML = `<div data-timeline-row-id="line"><div style="${look}"><pre></pre></div></div>`;
  const output = container.querySelector("pre");
  if (output) output.textContent = `The queue\n${"it failed\n".repeat(hits)}`;
  document.body.append(container);
  return container;
}

it.each([
  ["in view", ""],
  ["cut off", "height: 1.5em; overflow: hidden"],
])("looks once at the boxes around the words, not once for each word that is %s", (_, look) => {
  const container = chatWith(look);
  const styles = vi.spyOn(window, "getComputedStyle");
  const stop = markWords(container, "failed");
  expect(CSS.highlights.get("combraton-chat-search")?.size).toBe(hits);
  expect(styles.mock.calls.length).toBeLessThan(10);
  styles.mockRestore();
  stop();
  container.remove();
});
