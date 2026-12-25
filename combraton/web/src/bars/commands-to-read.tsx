// Every command that will run is in the strip or on its card. Where the strip has no room to show one
// whole, the bar says so beside Run and leads there.
import type { Workflow } from "@combraton/drawing";
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { CommandList } from "../parts/command-list.tsx";
import { counted } from "../receipt/words.ts";

interface Unseen {
  /** The commands of the strip that are cut off as it is scrolled now, the first one first. */
  readonly unseen: readonly HTMLElement[];
  readonly tell: (unseen: readonly HTMLElement[]) => void;
}
const UnseenContext = createContext<Unseen>({ unseen: [], tell: () => undefined });

/** Goes around the strip and the bar, so that the one knows what the other cannot show. */
export function CommandsInSight({ children }: { readonly children: ReactNode }) {
  const [unseen, tell] = useState<readonly HTMLElement[]>([]);
  const value = useMemo(() => ({ unseen, tell }), [unseen]);
  return <UnseenContext value={value}>{children}</UnseenContext>;
}

// Every twentieth part, so that also a long command that is only just cut is heard of.
const parts = Array.from({ length: 21 }, (_, part) => part / 20);
const isCut = ({ boundingClientRect: all, intersectionRect: seen }: IntersectionObserverEntry) =>
  seen.height < all.height - 1;

/** Watches the commands in a place, also those that come later. Returns the function that stops it. */
function watchCommands(place: HTMLElement, tell: Unseen["tell"]) {
  const cut = new Set<Element>();
  const commands = () => [...place.querySelectorAll("code")];
  const sight = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (isCut(entry)) cut.add(entry.target);
        else cut.delete(entry.target);
      }
      tell(commands().filter((one) => cut.has(one)));
    },
    { threshold: parts },
  );
  const look = () => {
    sight.disconnect();
    cut.clear();
    const all = commands();
    for (const one of all) sight.observe(one);
    if (all.length === 0) tell([]);
  };
  const changes = new MutationObserver(look);
  changes.observe(place, { childList: true, subtree: true, characterData: true });
  look();
  return () => {
    changes.disconnect();
    sight.disconnect();
    tell([]);
  };
}

/** The commands that no card shows whole, right under the first line of the strip. */
export function StripCommands({
  workflow,
  values,
}: {
  readonly workflow: Workflow;
  readonly values: Readonly<Record<string, string>>;
}) {
  const place = useRef<HTMLDivElement>(null);
  const { tell } = use(UnseenContext);
  useEffect(() => (place.current ? watchCommands(place.current, tell) : undefined), [tell]);
  return (
    <div ref={place} className="py-1.5 empty:hidden">
      <CommandList workflow={workflow} values={values} unseenOnly />
    </div>
  );
}

/** "1 command to read": beside Run while the strip cuts a command off. It leads to the first one. */
export function CommandsToRead() {
  const { unseen } = use(UnseenContext);
  const [first] = unseen;
  if (!first) return null;
  const read = () => {
    // With its step's name, and where both do not fit, the command.
    first.closest("li")?.scrollIntoView({ block: "nearest" });
    first.scrollIntoView({ block: "nearest" });
    first.focus({ preventScroll: true });
  };
  return <Button onClick={read}>{counted(unseen.length, "command")} to read</Button>;
}
