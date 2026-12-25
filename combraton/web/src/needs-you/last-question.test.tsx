import type { Answer, Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { callsOf } from "../../examples/fake-server.ts";
import { works } from "../../examples/works.ts";
import { CallsContext } from "../calls.ts";
import { StepsInFull } from "../templates/steps-in-full.tsx";
import { RequestButtons } from "./request.tsx";

// As agents have drawn a last question: neither answer goes on, so neither gives the work up.
const answers: readonly Answer[] = [
  { say: "Keep it", then: "end" },
  { say: "Stop here", then: "end" },
];

const run = works.get("question")?.runs[0];
if (!run) throw new Error('There is no example "question".');

describe("a last question whose answers all end", () => {
  it("has buttons that do not say the work is given up", () => {
    const asked = { kind: "question", requestId: "r", stepId: "ask", title: "Keep it?" } as const;
    const page = renderToStaticMarkup(
      <CallsContext value={callsOf("done")}>
        <RequestButtons
          run={run}
          request={{ ...asked, answers, canSendBack: false }}
          titled={false}
          onOpenChat={() => undefined}
        />
      </CallsContext>,
    );
    expect(page).toContain("Stop here");
    expect(page).not.toContain("ends the work");
  });

  it("is read in full without that promise", () => {
    const ask = { kind: "question", id: "ask", name: "Decide", question: "Keep it?" } as const;
    const workflow: Workflow = {
      format: "combraton.workflow/1",
      name: "A drawing",
      summary: "",
      useWhen: "",
      blanks: [],
      steps: [{ ...ask, answers, after: [] }],
      loops: [],
    };
    const page = renderToStaticMarkup(<StepsInFull workflow={workflow} values={{}} />);
    expect(page).toContain("You can answer: Keep it, Stop here</p>");
  });
});
