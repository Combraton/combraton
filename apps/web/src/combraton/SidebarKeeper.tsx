// What our pages want from the sidebar: room for a drawing beside a panel, its search.
import type { Host } from "@combraton/web";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { create } from "zustand";

import { useSidebar } from "../components/ui/sidebar";

interface Wanted {
  /** The panels beside a drawing, each narrow or not. One closes as the next one opens. */
  readonly panels: ReadonlyMap<symbol, boolean>;
  /** Whether the search in the sidebar shall have the keyboard. */
  readonly toSearch: boolean;
}

const useWanted = create<Wanted>(() => ({ panels: new Map(), toSearch: false }));

// A sidebar that comes over the page gives the keyboard to its first button. The search takes it after that.
function focusIn(field: HTMLElement): void {
  const sheet = field.closest("[data-mobile='true']");
  if (sheet === null || sheet.contains(document.activeElement)) field.focus();
  else sheet.addEventListener("focusin", () => field.focus(), { once: true });
}

/** Opens the sidebar and goes to its search. */
export const goToSearch = () => useWanted.setState({ toSearch: true });

/** While it is on the page, a panel stands beside the drawing. */
export const PanelRoom: Host["PanelRoom"] = ({ isNarrow }) => {
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- an entry in the list of panels, held while the panel is on the page
  useLayoutEffect(() => {
    const me = Symbol();
    const change = (then: (panels: Map<symbol, boolean>) => void) =>
      useWanted.setState(({ panels }) => {
        const next = new Map(panels);
        then(next);
        return { panels: next };
      });
    change((panels) => panels.set(me, isNarrow));
    return () => change((panels) => panels.delete(me));
  }, [isNarrow]);
  return null;
};

const searchBox =
  "[data-app-sidebar] input[type='search'], [data-mobile='true'] input[type='search']";

// The narrowest place that a drawing keeps beside a panel and the sidebar, and how wide a panel is.
const drawingRem = 43.75;
const panelRem = (isNarrow: boolean, windowRem: number) =>
  isNarrow ? 27.5 : windowRem >= 87.5 ? 35 : 31.25;

function isTight(isNarrow: boolean, windowWidth: number, box: Element | null): boolean {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const windowRem = windowWidth / rem;
  const wrapper = box?.closest("[data-slot='sidebar-wrapper']");
  const sidebar = wrapper ? getComputedStyle(wrapper).getPropertyValue("--sidebar-width") : "";
  return windowRem - Number.parseFloat(sidebar) / rem - panelRem(isNarrow, windowRem) < drawingRem;
}

/**
 * Folds the sidebar while a panel leaves too little of the drawing, and opens it again afterwards.
 * What the person does with the sidebar meanwhile stays. It stands inside the app's sidebar.
 */
export function SidebarKeeper({ windowWidth }: { readonly windowWidth: number }) {
  const { isMobile, open, setOpen, openMobile, setOpenMobile } = useSidebar();
  const panel = useWanted(({ panels }) => [...panels.values()].at(-1));
  const toSearch = useWanted((wanted) => wanted.toSearch);
  const box = useRef<HTMLSpanElement>(null);
  // "folded": we did it. "theirs": the person opened it beside a panel, until they close it.
  const state = useRef<{ now: "free" | "folded" | "theirs"; wasOpen: boolean }>({
    now: "free",
    wasOpen: open,
  });
  const keep = useEffectEvent((isOpen: boolean, isTooTight: boolean, hasPanel: boolean) => {
    const { now, wasOpen } = state.current;
    if (now === "folded" && isOpen && !wasOpen) state.current.now = "theirs";
    // Theirs stays theirs on the next drawing too, where another panel takes the place of this one.
    if (now === "theirs" && !isOpen) state.current.now = "free";
    state.current.wasOpen = isOpen;
    if (!hasPanel && state.current.now === "folded") state.current.now = "free";
    if (now === "folded" && !isOpen && !isTooTight) {
      state.current = { now: "free", wasOpen: true };
      setOpen(true, false);
    } else if (now === "free" && isOpen && isTooTight) {
      state.current.now = "folded";
      setOpen(false, false);
    }
  });
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- folds the app's own sidebar by the width of the window, which only the page knows
  useEffect(() => {
    if (isMobile) return;
    keep(
      open,
      panel !== undefined && isTight(panel, windowWidth, box.current),
      panel !== undefined,
    );
  }, [panel, open, windowWidth, isMobile]);
  const isShown = isMobile ? openMobile : open;
  const show = useEffectEvent(() => (isMobile ? setOpenMobile : setOpen)(true));
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- gives the keyboard to a part of the app's sidebar once that is on the page
  useEffect(() => {
    if (!toSearch) return;
    if (!isShown) {
      show();
      return;
    }
    useWanted.setState({ toSearch: false });
    const field = document.querySelector<HTMLElement>(searchBox);
    if (field !== null) focusIn(field);
  }, [toSearch, isShown]);
  return <span ref={box} hidden />;
}
