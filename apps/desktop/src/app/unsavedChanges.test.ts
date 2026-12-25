import { expect, it } from "vite-plus/test";

import { leaveQuestion } from "./unsavedChanges.ts";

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
