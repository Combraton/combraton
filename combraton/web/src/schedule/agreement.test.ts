import type { AgreedTo } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { differenceOf, textsOf } from "./agreement.ts";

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

const keys = (one: AgreedTo, first = one) => textsOf(one, first).map(({ stepId }) => stepId);

describe("what has to be read before a schedule is switched on", () => {
  it("is everything that the person says yes to", () => {
    expect(textsOf(agree, agree)).toEqual([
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
    const note = (version: number) => textsOf({ ...agree, version }, agree)[0];
    expect(note(4)).toMatchObject({ stepId: "drawing:4" });
    expect(note(5)).toMatchObject({ stepId: "drawing:5" });
  });
});

describe("what is not the same as when the page was opened", () => {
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
