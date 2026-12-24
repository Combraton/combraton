import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { firstRun } from "../../examples/compare-data.ts";
import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { plainDrawing } from "../work/reading.ts";
import { WorkScreen } from "../work/work-screen.tsx";
import { RunChanges } from "./run-changes.tsx";

const work: WorkView | undefined = works.get("question");
const asked = work?.runs[0]?.requests[0]?.title;
if (!work || !asked) throw new Error('There is no example "question".');

const shown = (part: React.ReactNode) =>
  renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf("question")}>{part}</CallsContext>
    </HostContext>,
  );

describe("a question that waits", () => {
  it("stands once in the open panel of its step", () => {
    const panel = shown(
      <WorkScreen
        work={work}
        place={{ ...plainDrawing, stepId: "window" }}
        onPlace={() => undefined}
        problem={null}
        plainChat={null}
      />,
    );
    const side = panel.slice(panel.indexOf("<aside"));
    // Its name for screen readers is not read on the screen.
    expect(side.split(`>${asked}<`)).toHaveLength(2);
    expect(side).not.toContain("What you are asked");
  });

  it("has what the steps before it changed", () => {
    expect(shown(<RunChanges run={firstRun} />)).toContain(
      "What &quot;Build the retry queue&quot; changed",
    );
    expect(shown(<RunChanges run={work.runs[0] ?? firstRun} />)).toBe("");
  });
});
