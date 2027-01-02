// What stands on the page "Make a schedule", what is still missing there, and the one press that
// switches it on.
import type { CallError, CallInput, WorkView } from "@combraton/drawing/views";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import { type ReadWhere, useReadFirst } from "../bars/use-read-first.ts";
import { readableAt } from "../bars/use-to-read.ts";
import { useCalls } from "../calls.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { useHost } from "../host.ts";
import { useLost } from "../parts/lost.ts";
import { useSend } from "../use-send.ts";
import { sentenceKey, textsOf } from "./agreement.ts";
import { sentenceOf } from "./schedule-words.ts";
import { type ToAgree, useToAgree } from "./use-to-agree.ts";
import { firstWhen, minutesOf, timesOf, type When, whenOf, wrongIn, wrongMinutes } from "./when.ts";

interface Fields {
  readonly when: When;
  readonly change: (when: Partial<When>) => void;
  readonly minutes: string;
  readonly changeMinutes: (minutes: string) => void;
  /** Something in them is not as it stood there when the page was opened. */
  readonly isChanged: boolean;
}

/** The page and its button. */
export interface MakeScheduleState extends ToAgree, Fields {
  /** All of it in one sentence, with the next time once the server has said it. */
  readonly sentence: string | null;
  /** Why the button is off, or `null`. */
  readonly off: string | null;
  /** The press is on its way, or the server said yes and its news of the work are not here yet. */
  readonly isSwitching: boolean;
  /** All of it was read, so the next press counts. */
  readonly isRead: boolean;
  /** Why the last press did nothing, or `null`. */
  readonly asked: string | null;
  /** Why the server did not switch it on. */
  readonly refused: CallError | null;
  /** A schedule was saved since the page was opened: in another window, or by a press whose answer was lost. */
  readonly isChangedMeanwhile: boolean;
  readonly press: () => void;
}

const agreedAt = ({ schedule }: WorkView) => schedule?.agreedAt ?? null;

const askedWords = (isTooLow: boolean) =>
  isTooLow
    ? "This window is too small to read all of this. Make it larger, or its letters smaller. Then press again."
    : "Read all of this first. Then press again.";

// The fields, filled in as they were agreed.
function useFields({ schedule }: WorkView): Fields {
  const [before] = useState(() => ({
    when: schedule ? whenOf(schedule.times) : firstWhen,
    minutes: String(schedule?.minutes ?? 60),
  }));
  const [when, setWhen] = useState(before.when);
  const [minutes, setMinutes] = useState(before.minutes);
  return {
    when,
    change: (next) => setWhen((now) => ({ ...now, ...next })),
    minutes,
    changeMinutes: setMinutes,
    isChanged: when !== before.when || minutes !== before.minutes,
  };
}

// The first thing that is wrong in the fields.
const wrongOf = ({ when, minutes }: Fields): string | null =>
  Object.values(wrongIn(when))[0] ??
  (minutesOf(minutes) === null ? `At the longest time: ${wrongMinutes}` : null);

// Sends the schedule. After the yes it waits until the page of the work has it: a page that still said
// "None" would not be true.
function useSwitchOn(work: WorkView, onDone: () => void) {
  const { saveSchedule } = useCalls();
  const sending = useSend();
  const isLost = useLost() !== null;
  // The schedule that the page knew when it was opened, and when the button was pressed.
  const [opened] = useState(() => agreedAt(work));
  const [pressed, setPressed] = useState(opened);
  const isSwitching = sending.off && !isLost;
  const isDone = sending.sent && agreedAt(work) !== pressed;
  const done = useEffectEvent(onDone);
  useEffect(() => {
    if (isDone) done();
  }, [isDone]);
  return {
    isLost,
    isSwitching,
    refused: sending.problem,
    isChangedMeanwhile: agreedAt(work) !== opened && !isSwitching,
    switchOn: (input: CallInput<"saveSchedule">) => {
      setPressed(agreedAt(work));
      return sending.send(() => saveSchedule(input));
    },
  };
}

// The entry with the name of a text holds that text once, as a command or as words. It is one page, so
// what was read of a text counts as long as the text is the same.
const onPage: ReadWhere = {
  name: "schedule",
  placeOf: (page, text) =>
    readableAt(
      page.querySelector(`[data-agreed="${CSS.escape(text.stepId)}"] :is(code, [data-words])`),
      text,
    ),
};

/** `onDone` is called once the page of the work has the new schedule. */
export function useMakeSchedule(work: WorkView, onDone: () => void): MakeScheduleState {
  const unsent = whyNotSent(useDrawingEdits(work));
  const fields = useFields(work);
  const times = useMemo(() => timesOf(fields.when), [fields.when]);
  const minutes = minutesOf(fields.minutes);
  const toAgree = useToAgree(work, times);
  const { shown, news, isNow, problem, askAgain } = toAgree;
  const { runsIn } = useHost();
  const sentence = times && sentenceOf(times, runsIn, isNow ? shown : null, toAgree.now);
  const texts = [
    ...(shown && news ? textsOf(shown.agree, news) : []),
    ...(sentence === null ? [] : [{ stepId: sentenceKey, text: sentence }]),
  ];
  const reading = useReadFirst(texts, onPage);
  const { switchOn, isLost, ...sending } = useSwitchOn(work, onDone);
  const { isSwitching } = sending;
  const [isAsked, setAsked] = useState(false);
  const whyOff = () => {
    if (isLost) return "This is off until the page is connected again.";
    if (isSwitching) return null;
    const missing = unsent ?? wrongOf(fields);
    if (missing !== null) return missing;
    if (problem !== null) return "It cannot be switched on as it is now.";
    return isNow ? null : "Looking up what it would run and when…";
  };
  const off = whyOff();
  const press = () => {
    if (off !== null || isSwitching || shown === null || minutes === null) return;
    const isRead = reading.ask() === "read";
    setAsked(!isRead);
    if (!isRead) return;
    // Exactly what stands on the page, and nothing that is fetched now.
    const { agree, times: of } = shown;
    void switchOn({ workId: work.workId, times: of, minutes, agree }).then((isSaved) => {
      if (!isSaved) askAgain();
    });
  };
  return {
    ...toAgree,
    ...fields,
    ...sending,
    sentence,
    off,
    isRead: reading.isRead,
    asked: isAsked && !reading.isRead ? askedWords(reading.isTooLow) : null,
    press,
  };
}
