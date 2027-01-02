import { scrollIntoSight } from "../parts/into-sight.ts";

// So much of the room stays for what is read over a foot, in pixels and as a part of it.
const least = 160;
const leastPart = 0.4;

/**
 * A `ref` for the foot of a tab, which stays in sight at the lower edge. Where it would leave too little
 * room to read, as with large letters on a phone, it stands at the end of what scrolls. The place around
 * it then has `data-crowded`: "all" where the head scrolls too, or else "here".
 */
export function leavesRoom(foot: HTMLElement | null) {
  const around = foot?.parentElement;
  const outside = around?.parentElement;
  if (!foot || !around || !outside) return undefined;
  const look = () => {
    const doAllScroll = getComputedStyle(outside).overflowY === "auto";
    const room = (doAllScroll ? outside : around).clientHeight;
    const isCrowded = room - foot.offsetHeight < Math.max(least, room * leastPart);
    const crowded = isCrowded ? (doAllScroll ? "all" : "here") : undefined;
    if (crowded === around.dataset["crowded"]) return;
    if (crowded) around.dataset["crowded"] = crowded;
    else delete around.dataset["crowded"];
    foot.style.position = isCrowded ? "static" : "";
    // The box can grow while somebody writes in it, and must not go from under their hands.
    if (foot.contains(document.activeElement)) scrollIntoSight(foot);
  };
  const sizes = new ResizeObserver(look);
  for (const one of [foot, around, outside]) sizes.observe(one);
  look();
  return () => {
    sizes.disconnect();
    delete around.dataset["crowded"];
  };
}
