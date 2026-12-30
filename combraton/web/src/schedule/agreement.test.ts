import type { AgreedTo } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { differenceOf, newsOf, textsOf } from "./agreement.ts";

const agree: AgreedTo = {
  version: 3,
  folder: "~/code/fernpost",
  commands: [
    { stepId: null, command: "npm ci" },
    { stepId: "tests", command: "npm test" },
  ],
  copyFiles: [".env", "local.json"],
  goal: "Look for broken links",
};

type Answer = Parameters<typeof newsOf>[0];
// The page was opened with `agree`, and this is what the server says by now.
const texts = (answer: Partial<Answer>, hasSchedule = false) => {
  const now = { agree, ...answer };
  return textsOf(now.agree, newsOf(now, { opened: agree, hasSchedule }));
};
const keys = (one: AgreedTo) =>
  textsOf(one, { alone: [], sinceYes: [] }).map(({ stepId }) => stepId);

describe("what has to be read before a schedule is switched on", () => {
  it("is everything that the person says yes to", () => {
    expect(texts({ since: null })).toEqual([
      { stepId: "prepare", text: "npm ci" },
      { stepId: "step:tests", text: "npm test" },
      { stepId: "goal", text: "Look for broken links" },
      { stepId: "folder", text: "~/code/fernpost" },
      { stepId: "files", text: ".env\nlocal.json" },
    ]);
  });

  it("is only what is there", () => {
    const { goal: _goal, ...rest } = agree;
    expect(keys({ ...rest, commands: [], copyFiles: [] })).toEqual(["folder"]);
    expect(keys({ ...agree, commands: [], copyFiles: [], goal: "  " })).toEqual(["folder"]);
  });

  it("keeps the command that prepares the folder apart from a step of that name", () => {
    const commands = [
      { stepId: null, command: "npm ci" },
      { stepId: "prepare", command: "make" },
    ];
    expect(new Set(keys({ ...agree, commands })).size).toBe(5);
  });

  it("has a line of its own for each new drawing, also when no command is another one", () => {
    const note = (version: number) => texts({ agree: { ...agree, version } })[0];
    expect(note(4)).toMatchObject({ stepId: "drawing:4" });
    expect(note(5)).toMatchObject({ stepId: "drawing:5" });
  });

  it("is each sentence of the server about what is different since the last yes", () => {
    const changes = ["Claude Code now builds.", "“make” gets the folder ready."];
    expect(texts({ since: { agreed: agree, changes } }, true).slice(0, 2)).toEqual([
      { stepId: "since:0", text: "Claude Code now builds." },
      { stepId: "since:1", text: "“make” gets the folder ready." },
    ]);
    expect(texts({ since: { agreed: agree, changes: [] } }, true)).toEqual(texts({ since: null }));
  });

  it("is that nobody knows it, where an older server says nothing of the last yes", () => {
    expect(texts({}, true)[0]?.text).toContain("Nobody can tell what has changed");
    // Without a yes before, there is nothing to know.
    expect(texts({}, false)).toEqual(texts({ since: null }));
  });
});

describe("what is not the same as before", () => {
  it("is nothing while nothing has changed", () => {
    expect(differenceOf(agree, agree)).toEqual({ changed: new Map(), gone: [] });
  });

  it("is named, and says whether it is new", () => {
    const now: AgreedTo = {
      ...agree,
      commands: [
        { stepId: "tests", command: "npm test -- all" },
        { stepId: "lint", command: "npm run lint" },
      ],
      copyFiles: [".env"],
    };
    expect(differenceOf(agree, now)).toEqual({
      changed: new Map([
        ["step:tests", "changed"],
        ["step:lint", "new"],
        ["files", "changed"],
      ]),
      gone: ["npm ci"],
    });
  });
});
