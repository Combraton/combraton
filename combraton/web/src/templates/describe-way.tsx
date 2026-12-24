import type { CheckResult } from "@combraton/drawing";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button, ProblemNote } from "../parts/index.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { useSend } from "../use-send.ts";
import { wayTexts } from "./kept.ts";

function NoAgent({ onSignIn }: { readonly onSignIn: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm">No agent is ready to write it.</p>
      <Button size="small" onClick={onSignIn}>
        Sign in to one
      </Button>
    </div>
  );
}

type Ready = ReturnType<typeof useHost>["agents"][number];

function WhoWrites({
  agents,
  agent,
  onPick,
}: {
  readonly agents: readonly Ready[];
  readonly agent: Ready["agent"];
  readonly onPick: (agent: Ready["agent"]) => void;
}) {
  return (
    <Field label="Who writes it">
      <select
        value={agent}
        onChange={(event) => {
          const picked = agents.find((one) => one.agent === event.target.value);
          if (picked) onPick(picked.agent);
        }}
        className={fieldLook}
      >
        {agents.map((one) => (
          <option key={one.agent} value={one.agent}>
            {agentNames[one.agent]}
          </option>
        ))}
      </select>
    </Field>
  );
}

function WriteRow({
  agent,
  empty,
  writing,
}: {
  readonly agent: Ready["agent"];
  readonly empty: boolean;
  readonly writing: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" look="main" disabled={empty || writing}>
        Write the template
      </Button>
      {writing ? (
        <p role="status" className="text-sm text-muted-foreground">
          {agentNames[agent]} is writing it. This takes a minute or two, so stay on this page.
        </p>
      ) : null}
    </div>
  );
}

/** Say what the template is for, and let an agent write it. */
export function DescribeWay({
  projectId,
  onFound,
  onWriting,
}: {
  readonly projectId: string;
  readonly onFound: (found: CheckResult) => void;
  /** Says that an agent is at it, so that nothing else is begun meanwhile. */
  readonly onWriting: (writing: boolean) => void;
}) {
  const { describeTemplate } = useCalls();
  const { agents, openAgentSettings } = useHost();
  const [words, setWords] = wayTexts.useKept(`${projectId} describe`);
  const [picked, setPicked] = useState(agents[0]?.agent);
  const sending = useSend();
  const agent = agents.find((one) => one.agent === picked)?.agent ?? agents[0]?.agent;
  if (!agent) return <NoAgent onSignIn={openAgentSettings} />;
  const write = async () => {
    onWriting(true);
    await sending.send(async () => {
      onFound(await describeTemplate({ projectId, words: words.trim(), agent }));
    });
    onWriting(false);
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (words.trim() !== "") void write();
      }}
    >
      <Field label="What is the template for, and what is different each time?">
        <textarea
          rows={3}
          value={words}
          placeholder="For example: fix a bug that a customer reported. The report is different each time."
          onChange={(event) => setWords(event.target.value)}
          className={`${fieldLook} field-sizing-content`}
        />
      </Field>
      <WhoWrites agents={agents} agent={agent} onPick={setPicked} />
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <WriteRow agent={agent} empty={words.trim() === ""} writing={sending.off} />
    </form>
  );
}
