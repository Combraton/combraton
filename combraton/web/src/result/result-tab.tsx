// "Result": what came out of a run that is over. What an agent said stands there as said by it.
import type { RunResult } from "@combraton/drawing/views";
import { useState } from "react";

import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { useRunFiles } from "../files/run-files.ts";
import { Jumps } from "./jumps.tsx";
import { useResult } from "./kept-result.ts";
import { openPoints } from "./open-points.ts";
import { ResultContent, type ResultProps, ResultWaiting } from "./result-content.tsx";

// The line under the head of a table, which no other text of Markdown looks like.
const tableLine = /^\s*\|?\s*:?-{3,}:?\s*\|[\s|:-]*$/m;

function Result({ result, ...props }: ResultProps & { readonly result: RunResult }) {
  const { run } = props;
  const [isLong, setLong] = useState(false);
  const changed = useRunFiles(run).value?.count ?? 0;
  return (
    <>
      {isLong ? (
        <Jumps
          runId={run.runId}
          hasTable={tableLine.test(result.answer?.said ?? "")}
          files={changed + result.files.length}
          points={openPoints(run, result).length}
        />
      ) : null}
      <div className="px-5 pt-3.5 pb-5">
        <ResultContent {...props} result={result} onLong={setLong} />
      </div>
    </>
  );
}

function ResultOf(props: ResultProps) {
  const { value } = useResult(props.run);
  return (
    <>
      <div className="px-5 pt-3.5 empty:hidden">
        <ResultWaiting {...props} />
      </div>
      {value === null ? null : <Result {...props} result={value} />}
    </>
  );
}

/** The result of the run on the screen. */
export function ResultTab({ run, onPlace }: WholeTabProps) {
  if (run === null) return null;
  const { runId } = run;
  return (
    <ResultOf
      key={runId}
      run={run}
      onStep={(stepId) => onPlace({ runId, stepId })}
      onChanges={() => onPlace({ runId, whole: "changes" })}
    />
  );
}
