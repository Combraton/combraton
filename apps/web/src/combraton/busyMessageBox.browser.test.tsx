// The message box opens while the page is busy. Its editor can then be gone before it is used.
import "../index.css";

import { createRef, useLayoutEffect, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import {
  type ComposerPromptEditorHandle,
  ComposerPromptEditorTiptap,
} from "../components/ComposerPromptEditorTiptap";

function Opens({ onChange }: { readonly onChange: (text: string) => void }) {
  const [text, setText] = useState("Keep it small");
  return (
    <ComposerPromptEditorTiptap
      editorRef={createRef<ComposerPromptEditorHandle>()}
      value={text}
      cursor={text.length}
      richTextEnabled
      contextRecords={new Map()}
      skills={[]}
      disabled={false}
      placeholder=""
      onChange={(next) => {
        setText(next);
        onChange(next);
      }}
      onPaste={() => {}}
    />
  );
}

// Tiptap throws an editor away that nobody uses after a millisecond. On a busy page that time can be
// over when the page is drawn and its effects did not run yet, as here.
function TimeIsOver({ waiting }: { readonly waiting: () => void }) {
  useLayoutEffect(waiting, [waiting]);
  return null;
}

describe("the message box on a busy page", () => {
  it("opens with its text and takes what is typed", async () => {
    const typed: string[] = [];
    const timers = vi.spyOn(globalThis, "setTimeout");
    let thrownAway = 0;
    const runTimers = () => {
      for (const [run, after] of timers.mock.calls) {
        if (after !== 1 || typeof run !== "function") continue;
        thrownAway += 1;
        run();
      }
      timers.mockRestore();
    };
    await using screen = await render(
      <>
        <Opens onChange={(text) => void typed.push(text)} />
        <TimeIsOver waiting={runTimers} />
      </>,
    );
    expect(thrownAway).toBeGreaterThan(0);
    const box = screen.getByRole("textbox");
    await expect.element(box).toHaveTextContent("Keep it small");
    await box.fill("Keep it small, please");
    await expect.poll(() => typed.at(-1)).toBe("Keep it small, please");
  });
});
