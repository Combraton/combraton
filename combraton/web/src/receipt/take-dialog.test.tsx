// The question before a merge when the result of the run did not come.
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { type Calls, CallsContext } from "../calls.ts";
import { useKeptResult } from "../result/kept-result.ts";
import { TakeDialog } from "./take-dialog.tsx";

const run = works.get("done")!.runs[0]!;

/** The dialog as it opens, after the page asked for the result and got this answer. */
async function openAfter(runResult: Calls["runResult"]) {
  const show = (part: React.ReactNode) =>
    renderToStaticMarkup(
      <CallsContext value={{ ...callsOf("done"), runResult }}>{part}</CallsContext>,
    );
  let kept: ReturnType<typeof useKeptResult> | undefined;
  function Page() {
    kept = useKeptResult(run.runId);
    return null;
  }
  show(<Page />);
  kept?.result.want("the end");
  await expect.poll(() => kept?.result.now().isAsking).toBe(false);
  return show(
    <TakeDialog run={run} paths={1} onTaken={() => undefined} onClose={() => undefined} />,
  );
}

describe("the question before a merge", () => {
  it("says that the result could not be read, with another try, and does not look for ever", async () => {
    const html = await openAfter(() => Promise.reject(new Error("no answer")));
    expect(html).toContain("Try again");
    expect(html).not.toContain("Looking at what would change.");
  });

  it("still looks while only the list of the merge is missing", async () => {
    const html = await openAfter(callsOf("done").runResult);
    expect(html).toContain("Looking at what would change.");
    expect(html).not.toContain("Try again");
  });
});
