// One example of @combraton/web in a real browser, with a server that a test can speak for.
import "../index.css";

import type { RunView, WorkListUpdate, WorkUpdate, WorkView } from "@combraton/drawing/views";
import {
  type Calls,
  CallsContext,
  type Host,
  HostContext,
  NameTipContext,
  plainDrawing,
  type WorkPlace,
} from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { rowOf, rows } from "@combraton/web/examples/works.ts";
import { WorkPage } from "@combraton/web/work-page";
import { type ReactNode, StrictMode, useState } from "react";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { nameTip } from "./NameTip";

// The page as the app would show it beside its sidebar, by default on a window of 1440 by 900.
function Screen({
  name,
  calls,
  at,
  copyText,
  width,
  host: own = {},
  height,
}: {
  readonly name: string;
  readonly calls: Calls;
  readonly at: Partial<WorkPlace>;
  readonly copyText: (text: string) => Promise<void>;
  /** How wide the page is beside the sidebar. */
  readonly width: number;
  readonly height: number;
  /** What the test does not leave to the fake app. */
  readonly host?: Partial<Host> | undefined;
}) {
  const [place, setPlace] = useState<WorkPlace>({ ...plainDrawing, ...at });
  const [host] = useState(() => ({
    ...fakeHost(() => undefined),
    copyText,
    ...own,
    openWork: (workId: string, next?: Partial<WorkPlace>) => {
      own.openWork?.(workId, next);
      setPlace({ ...plainDrawing, ...next });
    },
  }));
  return (
    <HostContext value={host}>
      <CallsContext value={calls}>
        <NameTipContext value={nameTip}>
          <div className="flex flex-col bg-background text-foreground" style={{ width, height }}>
            <WorkPage workId={name} place={place} />
          </div>
        </NameTipContext>
      </CallsContext>
    </HostContext>
  );
}

type Around = (page: ReactNode) => ReactNode;

// Puts the page of an example on a window of 1440 by 900, at the place the test asks for.
const shows =
  (screen: Omit<Parameters<typeof Screen>[0], "at" | "width" | "height">, around: Around) =>
  async (at: Partial<WorkPlace> = {}, width = 1152, height = 900) => {
    await page.viewport(1440, height);
    // Strict as the app is, so that what runs twice there runs twice here.
    return render(
      around(
        <StrictMode>
          <Screen {...screen} at={at} width={width} height={height} />
        </StrictMode>,
      ),
    );
  };

/** The rows of all examples, where the row of this work follows its changes. */
function liveRows(workNow: () => WorkView | undefined) {
  const listeners = new Set<(update: WorkListUpdate) => void>();
  const now = (): WorkListUpdate => {
    const work = workNow();
    const own = rows.map((row) => (row.workId === work?.workId ? rowOf(work) : row));
    return { type: "whole", rows: own };
  };
  const watchAllWork: Calls["watchAllWork"] = (_input, onUpdate) => {
    listeners.add(onUpdate);
    onUpdate(now());
    return () => listeners.delete(onUpdate);
  };
  return { watchAllWork, tell: () => listeners.forEach((listener) => listener(now())) };
}

// The page remembers by the call `runFiles` which files are open, and each test begins with none.
function freshCalls(name: string): Calls {
  const calls = callsOf(name);
  return { ...calls, runFiles: (input) => calls.runFiles(input) };
}

/**
 * The example `name`, with what its buttons send kept in `sent`. `change` sends every watcher a
 * changed run, and `changeWork` any other change. `calls` are the answers of the server that the
 * test gives itself.
 */
export function liveExample(
  name: string,
  calls: (base: Calls) => Partial<Calls> = () => ({}),
  { host, around = (page) => page }: { host?: Partial<Host>; around?: Around } = {},
) {
  const base = freshCalls(name);
  const first: WorkView[] = [];
  base.watchWork(
    { workId: name },
    (update) => (update.type === "whole" ? first.push(update.work) : undefined),
    () => undefined,
  );
  let [work] = first;
  if (!work) throw new Error(`There is no example "${name}".`);
  const listeners = new Set<(update: WorkUpdate) => void>();
  const list = liveRows(() => work);
  const sent: { readonly call: string; readonly input: unknown }[] = [];
  const keep = (call: string) => async (input: unknown) => {
    sent.push({ call, input });
    return {};
  };
  const own: Calls = {
    ...base,
    watchWork: (input, onUpdate, onProblem) => {
      if (input.workId !== name) return base.watchWork(input, onUpdate, onProblem);
      listeners.add(onUpdate);
      if (work) onUpdate({ type: "whole", work });
      return () => listeners.delete(onUpdate);
    },
    watchAllWork: list.watchAllWork,
    answer: keep("answer"),
    takeBackPermission: keep("takeBackPermission"),
    stopStep: keep("stopStep"),
    continueRun: keep("continueRun"),
    endRun: keep("endRun"),
  };
  const made: Calls = { ...own, ...calls(own) };
  const changeWork = (next: (work: WorkView) => WorkView) => {
    if (!work) return;
    const changed = next(work);
    work = changed;
    for (const listener of listeners) listener({ type: "whole", work: changed });
    list.tell();
  };
  const change = (next: (run: RunView) => RunView) =>
    changeWork((now) => ({ ...now, runs: now.runs.map(next) }));
  const copyText = async (text: string) => void (await keep("copyText")(text));
  const show = shows({ name, calls: made, copyText, host }, around);
  return { sent, change, changeWork, show };
}

/** What this browser remembers of the panel of the whole workflow, until the test ends. */
export function rememberPanel(as: "hidden" | "shown") {
  const key = "combraton.workflow-panel";
  if (as === "hidden") localStorage.setItem(key, as);
  else localStorage.removeItem(key);
  return { [Symbol.dispose]: () => localStorage.removeItem(key) };
}

/** Goes to the Plan, as a person does: a draft that can run opens on its chat. */
export const openPlan = () => page.getByRole("tab", { name: "Plan", exact: true }).click();

/** What lies on the whole workflow: the panel of a step, or the list of what waits. */
export const sheet = page.getByRole("complementary", { name: /^(?!The whole workflow$)/ });

/** Waits long enough for a key or an update that should do nothing to have done it. */
export const aMoment = () => new Promise((resolve) => setTimeout(resolve, 250));
