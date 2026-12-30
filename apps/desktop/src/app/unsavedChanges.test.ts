import { expect, it } from "vite-plus/test";

import { leaveQuestion, quitQuestion } from "./unsavedChanges.ts";

const runs =
  "1 run is at work. Quitting stops it. When you open Combraton again, it goes on or asks you to continue.";
const closed = "1 schedule will not start while Combraton is closed.";
const missed = "What it misses is not made up for.";
const one = `${closed} ${missed}`;

// What is lost by a quit comes first, then what it stops, then what does not start.
it.each([
  [0, 1, [], closed, missed],
  [1, 1, [], runs, one],
  [0, 1, ["A"], "Not saved yet: A.", one],
  [1, 1, ["A"], "Not saved yet: A.", `${runs}\n${one}`],
  [1, 0, ["A"], "Not saved yet: A.", runs],
  [1, 0, [], runs],
])(
  "asks before a quit: %i at work, %i on a schedule, unsaved %j",
  (atWork, scheduled, places, ...said) => {
    const { message, detail } = quitQuestion({ atWork, scheduled }, places);
    expect([message, ...(detail === undefined ? [] : [detail])]).toEqual(said);
  },
);

it.each([
  [[], "Your last changes are not saved."],
  [[""], "Your last changes are not saved."],
  [["A"], "Not saved yet: A."],
  [["A", "B"], "Not saved yet: A and B."],
  [["A", "B", "C"], "Not saved yet: A, B and C."],
  [["A", "B", "C", "D", "E"], "Not saved yet: A, B, C and 2 more."],
  // One without a name is counted, and never named.
  [["", "A"], "Not saved yet: A and 1 more."],
  [["The drawing of Why is it late?"], "Not saved yet: The drawing of Why is it late?"],
])("says where: %j", (places, message) => {
  expect(leaveQuestion(places).message).toBe(message);
});
