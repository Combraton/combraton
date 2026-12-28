// What an agent does now, on its card, at the end of the log and in the panel of its step.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeHost } from "../../examples/fake-host.tsx";
import { works } from "../../examples/works.ts";
import { HostContext } from "../host.ts";
import { LogEnd } from "../log/log-end.tsx";
import { LoggedRunContext } from "../log/who.tsx";
import { StepAbout } from "../step/status.tsx";
import { cardsOf, changesSentence, spokenLabel } from "./cards.ts";

const doing = "Editing messages.tsx";

function running(more: object): { readonly work: WorkView; readonly run: RunView } {
  const work = works.get("running");
  const first = work?.runs[0];
  if (!work || !first) throw new Error("There is no example of a run that goes on.");
  const steps = first.steps.map(({ doing: _doing, ...step }) =>
    step.state === "working" ? { ...step, ...more } : step,
  );
  const run = { ...first, steps };
  return { work: { ...work, runs: [run] }, run };
}

const cards = (more: object) => {
  const { work, run } = running(more);
  return cardsOf({ ...work, workflow: run.workflow, run, plainChat: null });
};
const cardAtWork = (more: object) => {
  const card = cards(more).find(({ state }) => state?.tone === "working");
  if (!card) throw new Error("No card works.");
  return card;
};

describe("a card at work", () => {
  it("says what its agent does now, and before the first action what it says today", () => {
    expect(cardAtWork({ doing })).toMatchObject({
      says: doing,
      during: null,
      state: { word: "Working", tone: "working" },
    });
    expect(cardAtWork({}).says).toBe("Working");
  });

  it("does not tell a screen reader each action, and still says that it works", () => {
    const label = spokenLabel(cardAtWork({ doing }), []);
    expect(label).toBe(spokenLabel(cardAtWork({}), []));
    expect(label).toContain("Working");
    expect(changesSentence(cards({}), cards({ doing }))).toBeNull();
  });
});

describe("the same words", () => {
  const nothing = () => undefined;

  it("stand at the end of the log", () => {
    const end = (more: object) => {
      const { work, run } = running(more);
      return renderToStaticMarkup(
        <HostContext value={fakeHost(nothing)}>
          <LoggedRunContext value={{ work, run, onOpen: nothing }}>
            <LogEnd work={work} run={run} onPlace={nothing} onOpenStep={nothing} />
          </LoggedRunContext>
        </HostContext>,
      );
    };
    expect(end({ doing })).toContain(doing);
    expect(end({})).not.toContain(doing);
  });

  it("stand in the panel of the step, below its state", () => {
    const { work, run } = running({ doing });
    const view = run.steps.find(({ state }) => state === "working");
    if (!view) throw new Error("No step works.");
    const step = run.workflow.steps.find(({ id }) => id === view.stepId);
    const page = renderToStaticMarkup(
      <HostContext value={fakeHost(() => undefined)}>
        <StepAbout {...{ work, run, view, step }} who="Codex" />
      </HostContext>,
    );
    expect(page).toContain("Working");
    expect(page).toContain(doing);
  });
});
