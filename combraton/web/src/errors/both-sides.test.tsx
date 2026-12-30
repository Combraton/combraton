import { expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { HostContext } from "../host.ts";
import { PauseFoot } from "./pause-foot.tsx";

it("shows both sides above the buttons when a review and an agent do not agree", () => {
  const run = works.get("loop-disagrees")?.runs[0];
  if (!run?.pause) throw new Error("There is no such example.");
  const page = renderToStaticMarkup(
    <HostContext value={fakeHost(() => undefined)}>
      <CallsContext value={callsOf("loop-disagrees")}>
        <PauseFoot run={run} pause={run.pause} projectId="fernpost" />
      </CallsContext>
    </HostContext>,
  ).replaceAll("&quot;", '"');
  const places = [
    "“Review the change” asks for this",
    "Keep failed messages for 30 days.",
    "“Build the retry queue” said last",
    "I did not change it. You chose 6 hours.",
    "Send it back with this note",
    "What the review wants goes with it.",
  ].map((words) => page.indexOf(words));
  expect(places).not.toContain(-1);
  expect(places).toEqual(places.toSorted((one, other) => one - other));
});
