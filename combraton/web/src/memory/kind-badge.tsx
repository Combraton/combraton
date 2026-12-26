import type { NoteKind } from "@combraton/drawing/views";

import { kindNames } from "./memory-words.ts";

const kindLooks: Readonly<Record<NoteKind, string>> = {
  decision: "border-primary/45 text-primary",
  finding: "border-line-strong text-soft",
  rejected: "border-dashed border-line-strong text-soft",
};

/** How a word about a note looks. */
export const badgeLook =
  "rounded-full border px-2 text-xs leading-4.5 font-semibold whitespace-nowrap";

/** What a note is, in one word. */
export const KindBadge = ({ kind }: { readonly kind: NoteKind }) => (
  <span className={`${badgeLook} ${kindLooks[kind]}`}>{kindNames[kind]}</span>
);
