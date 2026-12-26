import { expect, it } from "vite-plus/test";

import { answeredAlready, whyRefused } from "./lateAnswer";

const other = "Failed to submit user input.";

it("says that an answer was too late, also when that news comes after the refusal", async () => {
  expect(await whyRefused(() => false, other)).toBe(answeredAlready);
  let isAsked = true;
  setTimeout(() => (isAsked = false), 300);
  expect(await whyRefused(() => isAsked, other)).toBe(answeredAlready);
});

it("says what went wrong while the question is still open", async () => {
  expect(await whyRefused(() => true, other)).toBe(other);
});
