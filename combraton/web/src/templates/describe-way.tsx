import type { CheckResult } from "@combraton/drawing";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { ProjectContext, useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { AgentOptions } from "../parts/agent-options.tsx";
import { Field, fieldLook, FieldOfButton } from "../parts/field.tsx";
import { Select } from "../parts/select.tsx";
import { Button, ProblemNote } from "../parts/index.ts";
import { useModelName } from "../parts/model-name.ts";
import { ModelPicker } from "../parts/model-picker.tsx";
import { useSend } from "../use-send.ts";
import { useNewPlace, wayTexts } from "./kept.ts";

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

interface Writer {
  readonly agent: Ready["agent"];
  readonly model: string | null;
}

// Who was picked, as far as they are still there. `gone` is the model that is not offered any more.
function useWriter() {
  const { agents } = useHost();
  const [picked, setPicked] = useState<Writer | null>(null);
  const agent = agents.find((one) => one.agent === picked?.agent) ?? agents[0];
  const model = agent?.agent === picked?.agent ? (picked?.model ?? null) : null;
  const isGone = model !== null && !agent?.models.some((one) => one.model === model);
  return {
    writer: agent ? { agent: agent.agent, model: isGone ? null : model } : null,
    gone: isGone ? model : null,
    setPicked,
  };
}

function WhoWrites({
  agents,
  agent,
  model,
  gone,
  onPick,
}: {
  readonly agents: readonly Ready[];
  readonly agent: Ready["agent"];
  readonly model: string | null;
  /** The model that was picked and is not offered any more. */
  readonly gone: string | null;
  readonly onPick: (writer: Writer) => void;
}) {
  const nameOf = useModelName();
  return (
    <div className="flex flex-wrap gap-3 [&>:not(p)]:flex-1 [&>:not(p)]:basis-48">
      <Field label="Who writes it">
        <Select
          value={agent}
          onChange={(event) => {
            const picked = agents.find((one) => one.agent === event.target.value);
            // A model belongs to its agent.
            if (picked) onPick({ agent: picked.agent, model: null });
          }}
        >
          <AgentOptions chosen={agent} />
        </Select>
      </Field>
      <FieldOfButton label="Model">
        {(labelledBy) => (
          <ModelPicker
            agent={agent}
            model={model}
            onChange={(next) => onPick({ agent, model: next })}
            className={fieldLook}
            labelledBy={labelledBy}
          />
        )}
      </FieldOfButton>
      {gone === null ? null : (
        <p role="status" className="w-full text-sm text-muted-foreground">
          {nameOf(agent, gone)} is not offered any more, so the usual one writes the template.
        </p>
      )}
    </div>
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
  const [words, setWords] = wayTexts.useKept(`${projectId} describe`, useNewPlace(projectId));
  const { writer, gone, setPicked } = useWriter();
  const sending = useSend();
  if (writer === null) return <NoAgent onSignIn={openAgentSettings} />;
  const write = async () => {
    onWriting(true);
    await sending.send(async () => {
      onFound(await describeTemplate({ projectId, words: words.trim(), ...writer }));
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
      <ProjectContext value={projectId}>
        <WhoWrites agents={agents} {...writer} gone={gone} onPick={setPicked} />
      </ProjectContext>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <WriteRow agent={writer.agent} empty={words.trim() === ""} writing={sending.off} />
    </form>
  );
}
