// The tabs of the whole workflow and the one that is open, the same in the panel and on a page.
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";

import type { WholeTab } from "../host.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { leavesRoom } from "./leaves-room.ts";
import { firstTab, tabsOf, type WholeTabProps } from "./whole-tabs.ts";

// The arrow keys go from one tab to the next, as everywhere where tabs stand in a row.
function goAlong(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (step === undefined) return;
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[role='tab']")];
  const at = all.findIndex((one) => one === document.activeElement);
  const next = all[(at + step + all.length) % all.length];
  event.preventDefault();
  next?.focus();
  next?.click();
}

// The row of tabs. Tab reaches the one that is open, and the arrow keys the others.
function TabRow({
  id,
  tabs,
  run,
  open,
  onTab,
  className,
}: {
  readonly id: string;
  readonly tabs: ReturnType<typeof tabsOf>;
  readonly run: WholeTabProps["run"];
  readonly open: WholeTab;
  readonly onTab: (tab: WholeTab) => void;
  readonly className: string;
}) {
  return (
    <div className="shrink-0 border-b px-3 pb-2.25">
      <div
        role="tablist"
        aria-label="Parts of the workflow"
        onKeyDown={goAlong}
        className={`flex flex-wrap gap-0.75 ${className}`}
      >
        {tabs.map(({ name, label, Count }) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`${id}-${name}`}
            aria-selected={name === open}
            aria-controls={`${id}-body`}
            tabIndex={name === open ? 0 : -1}
            onClick={() => onTab(name)}
            className="flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-secondary aria-selected:text-foreground"
          >
            {label}
            {Count && run ? <Count run={run} /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

// The tab that was asked for, or else the first one. The end of a run brings a new first tab, which
// does not take the place of one that somebody reads.
function useOpenTab({ work, run }: WholeTabProps, tab: WholeTab | null) {
  const [read, setRead] = useState<WholeTab | null>(null);
  const tabs = tabsOf(work, run);
  const open = tabs.find(({ name }) => name === (tab ?? read)) ?? firstTab(work, run);
  const reads = () => setRead(open?.name ?? null);
  // `onInput` too: words that are spoken or put in by a program come without a key.
  const reading = { onPointerDown: reads, onKeyDown: reads, onWheel: reads, onInput: reads };
  return { tabs, open, reading };
}

// The tab with its foot. Whoever writes in the foot is on this tab as much as somebody who reads. Where
// the foot leaves too little room, both scroll as one, and the tabs over them stay.
// Whatever scrolls is `relative`: else the words for a screen reader stay behind when it scrolls, and make
// the page itself longer than the window.
const around = "relative flex min-h-0 flex-1 flex-col data-[crowded=here]:overflow-auto";

// In a low panel all of it scrolls, with the head and the tabs. So does a page in a low window.
const body =
  "relative flex min-h-0 flex-1 flex-col overflow-auto bg-background outline-none in-data-[crowded=here]:shrink-0 in-data-[crowded=here]:basis-auto in-data-[crowded=here]:overflow-visible [@container_panel_(max-height:24rem)]:overflow-visible";

// The box of the chat stays in sight, also where all of the panel scrolls.
const below = "has-data-ask-foot:sticky has-data-ask-foot:bottom-0 has-data-ask-foot:bg-background";

/** `tab` is the one that was asked for. Where it is not there, the first one opens. */
export function WorkflowTabs({
  tab,
  onTab,
  first = null,
  isPage = false,
  ...props
}: WholeTabProps & {
  readonly tab: WholeTab | null;
  readonly onTab: (tab: WholeTab) => void;
  /** Stands over what the tab shows, and scrolls with it. */
  readonly first?: ReactNode;
  /** On a page of its own both stand in the middle, as wide as a text can be read. */
  readonly isPage?: boolean;
}) {
  const id = useId();
  const { tabs, open, reading } = useOpenTab(props, tab);
  if (!open) return null;
  const { Body, Foot } = open;
  const middle = isPage ? "mx-auto w-full max-w-190" : "";
  return (
    <>
      <TabRow {...{ id, tabs, onTab }} run={props.run} open={open.name} className={middle} />
      <div {...reading} className={around}>
        <div
          ref={keepKeyboard}
          role="tabpanel"
          id={`${id}-body`}
          aria-labelledby={`${id}-${open.name}`}
          tabIndex={-1}
          // Another tab begins at its top, and the same one stays where the person was.
          key={open.name}
          className={`${body} ${isPage ? "[@media(max-height:36rem)]:overflow-visible" : ""}`}
        >
          <div className={`flex flex-1 flex-col ${middle}`}>
            {first}
            <Body {...props} />
          </div>
        </div>
        {Foot ? (
          <div ref={leavesRoom} className={below}>
            <div className={middle}>
              <Foot {...props} />
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
