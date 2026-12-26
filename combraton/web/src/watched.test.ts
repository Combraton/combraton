import {
  applyWorkUpdate,
  type CallError,
  type WorkUpdate,
  type WorkView,
} from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../examples/works.ts";
import { connectionLost } from "./problems.ts";
import { watchedStore } from "./watched.ts";

// A server under the test's control: it says when an update comes and when the connection is lost.
function watchedWork() {
  let send: (update: WorkUpdate) => void = () => undefined;
  let fail: (problem: CallError) => void = () => undefined;
  let open = 0;
  const store = watchedStore<WorkView | null, WorkUpdate>(
    null,
    applyWorkUpdate,
    (update, problem) => {
      open += 1;
      send = update;
      fail = problem;
      return () => {
        open -= 1;
      };
    },
  );
  return {
    store,
    send: (update: WorkUpdate) => send(update),
    fail: (problem: CallError) => fail(problem),
    open: () => open,
  };
}

const example = (name: string): WorkView => {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return work;
};

describe("watchedStore", () => {
  it("has nothing until the server sends the whole, and then follows each change", () => {
    const { store, send } = watchedWork();
    store.subscribe(() => undefined);
    expect(store.read()).toEqual({ state: null, problem: null, isAskedAgain: false });

    const work = example("running");
    send({ type: "whole", work });
    const [run] = work.runs;
    const [step] = run?.steps ?? [];
    if (!run || !step) throw new Error("The running example has no step.");
    send({ type: "step", runId: run.runId, step: { ...step, state: "done" } });
    expect(store.read().state?.runs[0]?.steps[0]?.state).toBe("done");
    expect(store.read().state?.runs[0]?.steps[1]).toBe(run.steps[1]);
  });

  it("keeps what it knows when the connection is lost, and clears the problem with news", () => {
    const { store, send, fail } = watchedWork();
    store.subscribe(() => undefined);
    const work = example("done");
    send({ type: "whole", work });
    fail(connectionLost());
    expect(store.read().state).toBe(work);
    expect(store.read().problem?.message).toBe("The connection is lost.");
    send({ type: "whole", work });
    expect(store.read().problem).toBeNull();
  });

  it("asks the server once for many screens, and stops with the last one", () => {
    const { store, open } = watchedWork();
    const stopFirst = store.subscribe(() => undefined);
    const stopSecond = store.subscribe(() => undefined);
    expect(open()).toBe(1);
    stopFirst();
    expect(open()).toBe(1);
    stopSecond();
    expect(open()).toBe(0);
  });

  it("tells its screens when something changed", () => {
    const { store, send } = watchedWork();
    let changes = 0;
    store.subscribe(() => {
      changes += 1;
    });
    send({ type: "whole", work: example("draft") });
    expect(changes).toBe(1);
  });
});
