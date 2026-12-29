import type { LastLines } from "@combraton/drawing/views";
import { ArrowDownIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { linesOf, liveWords } from "./output-lines.ts";
import type { Following } from "./use-check-now.ts";
import { OutputBox, OutputHead, OutputLines } from "./what-it-prints.tsx";

const none: LastLines = { text: "", isCut: false };

// How many lines came since the person scrolled up. Where the beginning is lost nobody can count.
function newLines(held: LastLines, now: LastLines): string | null {
  if (held.text === now.text) return null;
  const count = linesOf(now.text).length - linesOf(held.text).length;
  if (now.isCut || count < 1) return "New lines. Follow again";
  return `${count === 1 ? "1 new line" : `${count} new lines`}. Follow again`;
}

function Follows({ isHeld, isLost }: { readonly isHeld: boolean; readonly isLost: boolean }) {
  if (isLost) return <span className="text-warning-foreground">Not connected</span>;
  if (isHeld) return <span className="text-muted-foreground">You scrolled up</span>;
  return (
    <span className="flex items-center gap-1.5 font-semibold text-info">
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      Following
    </span>
  );
}

function ToTheEnd({ words, onClick }: { readonly words: string; readonly onClick: () => void }) {
  return (
    <div className="absolute inset-x-0 bottom-3 flex justify-center">
      <Button size="small" onClick={onClick}>
        <ArrowDownIcon aria-hidden />
        {words}
      </Button>
    </div>
  );
}

/**
 * What a command prints while it works. The newest line stays in sight. When the person scrolls up,
 * the lines stand still until they are back at the end.
 */
export function LiveOutput({ following: { atWork, isLost } }: { readonly following: Following }) {
  const box = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<LastLines | null>(null);
  const now = atWork ?? none;
  const shown = held ?? now;
  const lines = linesOf(shown.text);
  const more = held === null ? null : newLines(held, now);
  // After each render, because a line, the first one after a pause and a smaller box all move the end.
  useLayoutEffect(() => {
    if (held === null && box.current) box.current.scrollTop = box.current.scrollHeight;
  });
  const onScroll = () => {
    if (!box.current) return;
    const { scrollHeight, scrollTop, clientHeight } = box.current;
    const isAtEnd = scrollHeight - scrollTop - clientHeight < 8;
    if (isAtEnd) setHeld(null);
    else if (held === null) setHeld({ text: now.text, isCut: now.isCut });
  };
  const followAgain = () => {
    setHeld(null);
    box.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <OutputHead words={lines.length === 0 ? null : liveWords(shown)} copied={lines.join("\n")}>
        <Follows isHeld={held !== null} isLost={isLost} />
      </OutputHead>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <OutputBox ref={box} onScroll={onScroll}>
          <OutputLines lines={lines} />
          {held === null ? (
            <p className="mt-1.5 text-muted-foreground">
              {lines.length === 0 ? "No output yet." : "The next line will stand here."}
            </p>
          ) : null}
        </OutputBox>
        {more === null ? null : <ToTheEnd words={more} onClick={followAgain} />}
      </div>
      <p className="shrink-0 border-t bg-card px-4 py-3 text-xs text-muted-foreground">
        It passes only if the command exits with 0. You can go on with other cards. It keeps
        running.
      </p>
    </>
  );
}
