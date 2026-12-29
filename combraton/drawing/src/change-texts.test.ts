// Each text of a drawing that becomes another one is said, and none of them only as "words".
import { expect, it } from "vite-plus/test";

import { describeChange, describeChanges } from "./change.ts";
import type { Step, Workflow } from "./workflow.ts";

const build: Step = {
  kind: "agent",
  id: "build",
  name: "Mend the login",
  agent: "claude",
  files: "changes",
  brief: "Mend it for {{who}}.",
  gives: "the change",
  after: [],
};
const drawing: Workflow = {
  format: "combraton.workflow/1",
  name: "Mend it",
  summary: "The login works again.",
  useWhen: "The login is broken.",
  blanks: [{ id: "who", ask: "For whom?", example: "Guests" }],
  steps: [build],
  loops: [],
};
const long =
  "a branch that is pushed to origin and everything else that somebody could want to have";

it.each<[string, Partial<Workflow>, string]>([
  ["the name", { name: "Send it" }, "The drawing is now called “Send it”."],
  ["the summary", { summary: "It is sent." }, "The drawing now says about itself: “It is sent.”"],
  ["the use", { useWhen: "Always." }, "The drawing is now for this: “Always.”"],
  [
    "a step's name",
    { steps: [{ ...build, name: "Send the files" }] },
    "“Mend the login” is now called “Send the files”.",
  ],
  [
    "what a step hands on",
    { steps: [{ ...build, gives: long }] },
    `“Mend the login” now hands on “${long.slice(0, 57)}...”`,
  ],
  [
    "a question of the drawing",
    { blanks: [{ id: "who", ask: "Which server?", example: "Guests" }] },
    "The drawing now asks you “Which server?” instead of “For whom?”.",
  ],
  [
    "the example under one",
    { blanks: [{ id: "who", ask: "For whom?", example: "All" }] },
    "The example for “For whom?” is now “All”.",
  ],
  ["one that goes", { blanks: [] }, "The drawing no longer asks you “For whom?”."],
  [
    "one that comes",
    { blanks: [...drawing.blanks, { id: "when", ask: `When, and ${long}?`, example: "" }] },
    `The drawing now asks you “When, and ${long}?”.`,
  ],
])("says that %s is different", (_name, change, sentence) => {
  expect(describeChanges(drawing, { ...drawing, ...change })).toEqual([sentence]);
});

it("tells an edit by hand only what an agent hands on, as nothing else works differently", () => {
  const steps = [{ ...build, gives: "a list" }];
  expect(describeChange(drawing, { ...drawing, steps })).toBe(
    "“Mend the login” now hands on “a list”.",
  );
  expect(describeChange(drawing, { ...drawing, name: "Send it" })).toBeNull();
});
