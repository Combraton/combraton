// What an agent said goes to a phone without the paths of this computer.
import type { StepView } from "@combraton/drawing/views";
import { expect, it } from "vite-plus/test";

import { finishedMessage } from "../src/finished.ts";
import { waitingOf } from "../src/wanted.ts";
import { asking, paused, permission, receipt, run, workWith } from "./examples.ts";

const paths = ["/Users/ana/Desktop/plan.md", "~/plan.md", "file:///srv/plan.md", "C:\\plans\\a.md"];

it.each(paths)("the end of a run and a pause name no path: %s", (path) => {
  const line = `Wrote ${path}, all of it`;
  const done = [{ name: "Build it", line }];
  const full = { ...receipt, done, proved: [], notProved: [line] };
  const end = finishedMessage(asking, run, full).text;
  const lost = finishedMessage(asking, { ...run, now: line }, null).text;
  const withLine = (steps: readonly StepView[]) => steps.map((step) => ({ ...step, line }));
  const [asked] = asking.runs;
  const [stuck] = paused().runs;
  if (!asked || !stuck?.pause) throw new Error("The examples have no run.");
  const loops = [{ from: "tests", backTo: "build", max: 2 }];
  const atLimit = {
    ...stuck,
    steps: withLine(stuck.steps),
    workflow: { ...stuck.workflow, loops },
    pause: { ...stuck.pause, why: "loopLimit", text: "It still fails." },
  } as const;
  const messages = [
    ...waitingOf(workWith({ ...asked, steps: withLine(asked.steps) })),
    ...waitingOf(workWith({ ...stuck, pause: { ...stuck.pause, text: line } })),
    ...waitingOf(workWith(atLimit)),
  ].map(({ shown }) => shown.text);
  expect(messages).toHaveLength(3);
  for (const text of [end, lost, ...messages]) {
    expect(text).not.toContain(path);
    expect(text).toContain("Wrote [hidden]");
  }
});

it("a permission keeps the path, because nobody can answer without it", () => {
  const work = workWith({ state: "needsYou", requests: [permission("cat /Users/ana/plan.md")] });
  expect(waitingOf(work)[0]?.shown.text).toContain("cat /Users/ana/plan.md");
});
