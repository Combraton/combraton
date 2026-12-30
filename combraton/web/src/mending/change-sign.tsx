import { badgeLook } from "../memory/kind-badge.tsx";
import type { StepRow } from "./proposal-rows.ts";

/** What a proposal does with a step. */
export type StepChange = StepRow["what"];

const looks: Readonly<Record<StepChange, string>> = {
  New: "border-foreground bg-foreground text-card",
  Changed: "border-foreground bg-card text-foreground",
  Removed: "border-line-loud bg-secondary text-soft",
};

/** "New", "Changed" or "Removed", in the box of a proposal and on the cards of its drawing. */
export const ChangeSign = ({ what }: { readonly what: StepChange }) => (
  <span className={`${badgeLook} ${looks[what]}`}>{what}</span>
);
