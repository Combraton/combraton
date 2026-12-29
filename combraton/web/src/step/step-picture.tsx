// A picture that a step changed. The server is asked for it only once somebody wants to see it.
import type { StepDetails } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { ChangedPicture } from "../files/changed-picture.tsx";
import { isPicture, nameAndFolder, noLinesWords } from "../files/file-words.ts";
import { Button } from "../parts/button.tsx";

interface StepPictureProps {
  readonly runId: string;
  readonly stepId: string;
  readonly path: string;
  /** Another one means that the step may have written the file again. */
  readonly news: string;
}

function StepPicture({ runId, stepId, path, news }: StepPictureProps) {
  const { runFilePicture } = useCalls();
  const [isShown, setShown] = useState(false);
  return (
    <div className="flex shrink-0 flex-col items-start gap-2">
      <Button size="small" aria-expanded={isShown} onClick={() => setShown(!isShown)}>
        {isShown ? "Hide" : "Show"} {nameAndFolder(path).name}
      </Button>
      {isShown ? (
        <div className="w-full">
          <ChangedPicture
            path={path}
            picture={{
              ask: (side) => runFilePicture({ runId, path, stepId, round: null, side }),
              news,
            }}
            otherwise={noLinesWords("notText", path)}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Shows a changed file of the newest round as a picture. `null` for one with lines or another name. */
export const pictureOfStep =
  (step: Omit<StepPictureProps, "path">) =>
  ({ path, patch }: StepDetails["changedFiles"][number]) =>
    patch === null && isPicture(path) ? <StepPicture key={path} path={path} {...step} /> : null;
