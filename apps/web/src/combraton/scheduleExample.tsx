// A workflow that gets a schedule, with a server that a test can speak for, and what it takes to read
// the page and to press its button. The time goes by only as the test says.
import type { AgreedTo, CallInput, ScheduleView, SinceLastYes } from "@combraton/drawing/views";
import type { Calls, Host } from "@combraton/web";
import { agreed, scheduleOn } from "@combraton/web/examples/schedules.ts";
import { page } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { liveExample } from "./liveExample";
import { whileTimeStands } from "./oneCommand";

/** A Tuesday at 21:30 in India, where the server of these tests stands. */
export const tuesday = () => fakeTimers({ now: Date.parse("2026-12-29T16:00:00Z") });
/** The next morning at nine there. */
export const nextMorning = "2026-12-30T03:30:00.000Z";

/** The page in the panel. */
export const panel = page.getByRole("complementary", { name: /^(Make a|Change the) schedule$/ });
/** Its main button. */
export const switchOn = panel.getByRole("button", { name: /^(Switch on|Save) the schedule$/ });
/** Presses it, and no time goes by meanwhile. */
export const pressSwitch = () => whileTimeStands(() => switchOn.click());

/** So high that all of the page is in sight at once. */
export const tall = 1500;

const zone = "Asia/Kolkata";
const inIndia: ScheduleView = { ...scheduleOn, zone, nextAt: nextMorning };

// The page takes only a newer drawing than the one that it has seen in an earlier test.
let version = 100;

// The two calls of the page, and what the server knows meanwhile.
function fakeServer() {
  const saved: CallInput<"saveSchedule">[] = [];
  const asked: CallInput<"toSchedule">[] = [];
  let agree: AgreedTo = { ...agreed, version };
  let nextAt = nextMorning;
  let refusal: Error | null = null;
  let since: SinceLastYes | null | "unknown" = null;
  const calls = {
    toSchedule: async (input) => {
      asked.push(input);
      return { agree, zone, nextAt, ...(since !== "unknown" && { since }) };
    },
    saveSchedule: async (input) => {
      if (refusal !== null) throw refusal;
      saved.push(input);
      return {};
    },
  } satisfies Partial<Calls>;
  return {
    calls,
    saved,
    asked,
    /** What it would run from now on. The page hears of it only when it asks. */
    would: (change: Partial<AgreedTo>) => {
      agree = { ...agree, ...change };
      return agree;
    },
    refuse: (error: Error | null) => {
      refusal = error;
    },
    /** What is different since the last yes. An older server does not say it: it is "unknown" then. */
    changed: (changes: readonly string[] | "unknown", then: Partial<AgreedTo> = {}) => {
      since = changes === "unknown" ? changes : { agreed: { ...agree, ...then }, changes };
    },
    /** When a schedule would start next, as it counts from now on. */
    startsNext: (at: string) => {
      nextAt = at;
    },
  };
}

/** The example, and every schedule that reached the server. A yes shows on the page at `isKnown`. */
export function scheduleExample({
  name = "schedule",
  host,
  calls = () => ({}),
}: {
  readonly name?: string;
  readonly host?: Partial<Host>;
  readonly calls?: (base: Calls) => Partial<Calls>;
} = {}) {
  version += 1;
  const server = fakeServer();
  const answers = (base: Calls) => ({ ...server.calls, ...calls(base) });
  const example = liveExample(name, answers, host ? { host } : {});
  example.changeWork((work) => ({ ...work, version }));
  return {
    ...example,
    ...server,
    /** The drawing changes, and the page of the work says so at once. */
    draw: (change: Partial<AgreedTo>) => {
      version += 1;
      const agree = server.would({ ...change, version });
      example.changeWork((work) => ({ ...work, version }));
      return agree;
    },
    /** The news of the work have the schedule. */
    isKnown: (schedule: Partial<ScheduleView> = {}) =>
      example.changeWork((work) => ({
        ...work,
        schedule: { ...inIndia, agreedAt: "2026-12-29T16:00:01.000Z", ...schedule },
      })),
  };
}
