import { type Host, LeaveQuestion } from "@combraton/web";
import { useBlocker } from "@tanstack/react-router";
import type { ComponentProps } from "react";

import { readTemplateSearch } from "./templateAddress";

interface Place {
  readonly pathname: string;
  readonly search: object;
}

const templateIn = ({ search }: Place) => readTemplateSearch({ ...search }).template;

const isSamePage = (one: Place, other: Place) =>
  one.pathname === other.pathname && templateIn(one) === templateIn(other);

/** Asks before the person leaves the page of a template, by a link, by Back or by closing it. */
export function LeaveGuard({ isUnsaved, isSaving, onLeave }: ComponentProps<Host["LeaveGuard"]>) {
  const blocked = useBlocker({
    shouldBlockFn: ({ current, next }) => isUnsaved() && !isSamePage(current, next),
    enableBeforeUnload: isUnsaved,
    withResolver: true,
  });
  if (blocked.status !== "blocked") return null;
  const leave = () => {
    onLeave();
    blocked.proceed();
  };
  return <LeaveQuestion isSaving={isSaving} onStay={blocked.reset} onLeave={leave} />;
}
