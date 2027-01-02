// What the tests of a proposed change share: its box, a press on "Apply", and a server that keeps what the
// person decided.
import type { Proposal } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { decided, proposed } from "@combraton/web/examples/proposals.ts";
import { expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { button } from "./askExample";
import { liveExample } from "./liveExample";

/** The box of a proposed change. */
export const proposal = page.getByRole("region", { name: "A proposed change" });
/** What it says after a press that came too early. */
export const readFirst = proposal.getByText("Read all of it first. Then press Apply again.");

/** Where the box stands, and a window that is high enough for all of it at once. */
export const inChat = [{ whole: "chat" }, 1152, 1900] as const;

/** The button "Apply", also where it has more words. */
export const apply = () => button(/^Apply/);

/** Presses it at once. A browser counts the clicks of a double click, and `detail` is that number. */
export const click = (detail = 1, on = apply()) =>
  on.element().dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));

const nextPicture = requestAnimationFrame;
/** The browser tells of a scroll with its next picture, also while the timers of the page stand still. */
export const aScrollIsHeard = () =>
  new Promise((resolve) => nextPicture(() => nextPicture(() => resolve(undefined))));

/** Waits for the box with its button. */
export const shown = () => expect.element(apply()).toBeVisible();

const all = [
  ...proposed,
  ...decided.map(({ work, proposals }) => ({ work, proposal: proposals[0]! })),
];

/** The proposal of an example as the server sends it. */
export const proposalOf = (name: string): Proposal =>
  all.find(({ work }) => work.workId === name)!.proposal;

/** An example with a proposal that the test can change, and the decisions that reached the server. */
export function deciding(name: string, calls: Partial<Calls> = {}, first = proposalOf(name)) {
  let now = first;
  const sent: { readonly call: string; readonly input: unknown }[] = [];
  let reads = 0;
  const keep = (call: string) => async (input: unknown) => {
    sent.push({ call, input });
    return {};
  };
  const live = liveExample(name, () => ({
    showProposal: async () => {
      reads += 1;
      return now;
    },
    applyProposal: keep("apply"),
    takeBackProposal: keep("takeBack"),
    dismissProposal: keep("discard"),
    ...calls,
  }));
  const becomes = (next: (proposal: Proposal) => Proposal) => {
    now = next(now);
  };
  // The page hears of it, because the drawing got another number.
  const isHeard = () => live.changeWork((work) => ({ ...work, version: work.version + 1 }));
  return { ...live, sent, becomes, isHeard, reads: () => reads };
}

/** Changes what the press of a proposal would do. */
export const withCan =
  (more: Partial<NonNullable<Proposal["can"]>>) =>
  (one: Proposal): Proposal => ({ ...one, can: one.can && { ...one.can, ...more } });

/** Another command for the last check of the example. */
export const command = (text: string) => [
  { stepId: "tests", name: "Notification tests", command: text, before: "npm test -- notify" },
];
