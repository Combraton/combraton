import { type Host, LeaveQuestion } from "@combraton/web";
import { useBlocker, useLocation } from "@tanstack/react-router";
import { type ComponentProps, useEffect, useRef } from "react";

import { readTemplateSearch } from "./templateAddress";

interface Place {
  readonly pathname: string;
  readonly search: object;
}

const templateIn = ({ search }: Place) => readTemplateSearch({ ...search }).template;

const isSamePage = (one: Place, other: Place) =>
  one.pathname === other.pathname && templateIn(one) === templateIn(other);

// After a refused step the router always goes one page forward, also where the person had pressed
// Forward. So this goes back to the page of the template by its own key in the browser's history.
// A browser without the Navigation API stays as the router leaves it.
function useWayBack() {
  const here = useLocation({ select: ({ href }) => href });
  const page = useRef<{ readonly here: string; readonly key: string | undefined }>(null);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- keeps the browser's own name of the page on screen, which is another one as soon as a step is refused
  useEffect(() => {
    page.current = { here, key: window.navigation?.currentEntry?.key };
  }, [here]);
  return () => {
    const key = page.current?.key;
    if (key === undefined) return;
    // The router takes its own step first.
    setTimeout(() => void window.navigation?.traverseTo(key).finished?.catch(() => undefined), 0);
  };
}

/** Asks before the person leaves the page of a template, by a link, by Back or by closing it. */
export function LeaveGuard({ isUnsaved, isSaving, onLeave }: ComponentProps<Host["LeaveGuard"]>) {
  const blocked = useBlocker({
    shouldBlockFn: ({ current, next }) => isUnsaved() && !isSamePage(current, next),
    // A close or a reload is held back where the changes are kept, as for everything unsaved.
    enableBeforeUnload: false,
    withResolver: true,
  });
  const goBack = useWayBack();
  if (blocked.status !== "blocked") return null;
  const stay = () => {
    blocked.reset();
    goBack();
  };
  const leave = () => {
    onLeave();
    blocked.proceed();
  };
  return <LeaveQuestion isSaving={isSaving} onStay={stay} onLeave={leave} />;
}
