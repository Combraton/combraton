import { AgentId } from "@combraton/drawing";
import type { StepState } from "@combraton/drawing/views";
import { useState } from "react";

import { ClashNote } from "../src/errors/clash-note.tsx";
import {
  AgentMark,
  agentNames,
  Badge,
  Button,
  Dialog,
  ProblemNote,
  StateWord,
  stepLook,
  ViewSwitch,
} from "../src/parts/index.ts";
import { StartedNote } from "../src/start/started-note.tsx";
import { useAnswer } from "../src/use-answer.ts";
import { callsOf } from "./fake-server.ts";

const states: readonly StepState[] = [
  "waiting",
  "working",
  "needsYou",
  "done",
  "failed",
  "stopped",
];

const failingCall = () => callsOf("draft").startRun({ workId: "draft", seen: 1 });

/** Every small part of our screens in one place, to compare them in light and dark. */
export function PartsPage() {
  const [open, setOpen] = useState(false);
  const { problem } = useAnswer(failingCall);
  const [view, setView] = useState<"chat" | "drawing">("chat");
  return (
    <main className="flex flex-col items-start gap-6 p-6">
      <div className="flex flex-wrap gap-2">
        <Button look="main">Run</Button>
        <Button onClick={() => setOpen(true)}>Open a dialog</Button>
        <Button look="quiet">Cancel</Button>
        <Button look="danger">Stop</Button>
        <Button disabled>Not now</Button>
        <Button size="small">Small</Button>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {states.map((state) => (
          <StateWord key={state} {...stepLook({ state, proved: false, reused: false })} />
        ))}
        <StateWord {...stepLook({ state: "done", proved: true, reused: false })} />
      </div>
      <div className="flex items-center gap-3">
        <Badge>4</Badge>
        <Badge look="needsYou">2</Badge>
        <Badge look="failed">1</Badge>
        {([...AgentId.literals, "unknown"] as const).map((agent) => (
          <span key={agent} className="flex items-center gap-1 text-sm">
            <AgentMark agent={agent} named /> {agentNames[agent]}
          </span>
        ))}
      </div>
      <ViewSwitch view={view} onChange={setView} />
      <ViewSwitch view="drawing" noChat="No agent has a chat here yet." onChange={setView} />
      <StartedNote onOpen={() => setOpen(true)} onClose={() => setOpen(false)} />
      <ClashNote files={["src/notify/send.ts", "src/notify/queue.ts"]} />
      {problem === null ? null : (
        <ProblemNote problem={problem}>
          <Button size="small">Continue</Button>
        </ProblemNote>
      )}
      {open ? (
        <Dialog title="Before the first run" onClose={() => setOpen(false)}>
          <p className="text-sm">How should a new folder of this project be prepared?</p>
          <Button look="main" onClick={() => setOpen(false)}>
            Save
          </Button>
        </Dialog>
      ) : null}
    </main>
  );
}
