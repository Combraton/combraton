// The message box opens while the page is busy. Its editor can then be gone before it is used.
import "../index.css";

import {
  createRef,
  lazy,
  type ReactNode,
  type RefObject,
  Suspense,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import {
  type ComposerPromptEditorHandle,
  ComposerPromptEditorTiptap,
} from "../components/ComposerPromptEditorTiptap";

type Handle = RefObject<ComposerPromptEditorHandle | null>;

function Box({
  handle,
  isRich = true,
  onChange,
}: {
  readonly handle?: Handle;
  readonly isRich?: boolean;
  readonly onChange?: (text: string) => void;
}) {
  const [text, setText] = useState("Keep it small");
  const [own] = useState<Handle>(() => createRef());
  return (
    <ComposerPromptEditorTiptap
      editorRef={handle ?? own}
      value={text}
      cursor={text.length}
      richTextEnabled={isRich}
      contextRecords={new Map()}
      skills={[]}
      disabled={false}
      placeholder=""
      onChange={(next) => {
        setText(next);
        onChange?.(next);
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

// `wait` watches for editors that wait to be thrown away, and what it gives throws them away.
function busyPage() {
  const page = { thrownAway: 0 };
  const wait = () => {
    const timers = vi.spyOn(globalThis, "setTimeout");
    return () => {
      for (const [run, after] of timers.mock.calls) {
        if (after !== 1 || typeof run !== "function") continue;
        page.thrownAway += 1;
        run();
      }
      timers.mockRestore();
    };
  };
  return { page, wait };
}

function FocusesAtOnce({ handle, children }: { handle: Handle; children: ReactNode }) {
  useEffect(() => handle.current?.focusAtEnd(), [handle]);
  return children;
}

describe("the message box on a busy page", () => {
  it("opens with its text and takes what is typed", async () => {
    const typed: string[] = [];
    const { page, wait } = busyPage();
    await using screen = await render(
      <>
        <Box onChange={(text) => void typed.push(text)} />
        <TimeIsOver waiting={wait()} />
      </>,
    );
    expect(page.thrownAway).toBeGreaterThan(0);
    const box = screen.getByRole("textbox");
    await expect.element(box).toHaveTextContent("Keep it small");
    await box.fill("Keep it small, please");
    await expect.poll(() => typed.at(-1)).toBe("Keep it small, please");
  });

  it("gets the keyboard when the page asks for it at once", async () => {
    const handle: Handle = createRef();
    const { page, wait } = busyPage();
    await using screen = await render(
      <FocusesAtOnce handle={handle}>
        <Box handle={handle} />
        <TimeIsOver waiting={wait()} />
      </FocusesAtOnce>,
    );
    expect(page.thrownAway).toBeGreaterThan(0);
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
  });

  it("keeps the keyboard when the person changes to plain text", async () => {
    const { page, wait } = busyPage();
    const drawn = (isRich: boolean, waiting: () => void) => (
      <>
        <Box isRich={isRich} />
        <TimeIsOver waiting={waiting} />
      </>
    );
    await using screen = await render(drawn(true, () => {}));
    await screen.getByRole("textbox").click();
    await screen.rerender(drawn(false, wait()));
    expect(page.thrownAway).toBeGreaterThan(0);
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
  });

  // React then holds the page back until 300 ms after "Wait" came, long after Tiptap's millisecond.
  it("opens when its code comes a moment later", async () => {
    let arrive: (code: { default: () => ReactNode }) => void = () => {};
    const Late = lazy(() => new Promise<{ default: () => ReactNode }>((come) => (arrive = come)));
    await using screen = await render(
      <Suspense fallback={<p>Wait</p>}>
        <Late />
      </Suspense>,
    );
    await expect.element(screen.getByText("Wait")).toBeVisible();
    arrive({ default: () => <Box /> });
    await expect.element(screen.getByRole("textbox")).toHaveTextContent("Keep it small");
  });
});
