// A picture that a step changed. The server is asked for it only once somebody wants to see it.
import { showSigns } from "@combraton/drawing";
import type { StepDetails } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { ChangedPicture } from "../files/changed-picture.tsx";
import { isPicture, nameAndFolder, noLinesWords } from "../files/file-words.ts";
import { Button } from "../parts/button.tsx";

type Files = StepDetails["changedFiles"];

interface StepPictureProps {
  readonly runId: string;
  readonly stepId: string;
  readonly file: Files[number];
  /** All files of the step. The name of a file alone can be that of two. */
  readonly files: Files;
}

function StepPicture({ runId, stepId, file, files }: StepPictureProps) {
  const { runFilePicture } = useCalls();
  const [isShown, setShown] = useState(false);
  const { path, how, content = "" } = file;
  const { name } = nameAndFolder(path);
  const isAlone = files.every((one) => one === file || nameAndFolder(one.path).name !== name);
  return (
    <div className="flex shrink-0 flex-col items-start gap-2">
      <Button size="small" aria-expanded={isShown} onClick={() => setShown(!isShown)}>
        <span className="wrap-anywhere">
          {isShown ? "Hide" : "Show"} {isAlone ? name : showSigns(path)}
          {how === "removed" ? ", removed" : ""}
        </span>
      </Button>
      {isShown ? (
        <div className="w-full">
          <ChangedPicture
            path={path}
            picture={{
              ask: (side) => runFilePicture({ runId, path, stepId, round: null, side }),
              // A picture is large, so it is asked for again only when it is another one.
              news: content,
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
  (step: Pick<StepPictureProps, "runId" | "stepId">) => (file: Files[number], files: Files) =>
    file.patch === null && isPicture(file.path) ? (
      <StepPicture key={file.path} {...{ file, files }} {...step} />
    ) : null;
