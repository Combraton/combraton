// A changed picture as it was and as it is, beside each other where there is room.
import { showSigns } from "@combraton/drawing";
import type { PictureSide, RunFilePicture } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { howWords } from "./file-words.ts";
import { follower, useFollowed } from "./follower.ts";
import { PictureImage } from "./picture-image.tsx";
import { alikeWords, noPictureWords, pictureSize } from "./picture-words.ts";

/** How the page gets a picture. */
export interface PictureQuestion {
  readonly ask: (side: PictureSide) => Promise<RunFilePicture>;
  /** Another one means that the file may be another one too. */
  readonly news: string;
}

const labels = { before: "Before", now: "Now" } as const;

function Side({
  side,
  picture,
  path,
}: {
  readonly side: PictureSide;
  readonly picture: RunFilePicture;
  readonly path: string;
}) {
  const label = labels[side];
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-h-24 items-center justify-center overflow-hidden rounded-lg border bg-muted">
        {"data" in picture ? (
          <PictureImage picture={picture} name={`${label}: ${showSigns(path)}`} />
        ) : (
          <p className="p-3 text-[0.8125rem]">{noPictureWords(picture.noPicture)}</p>
        )}
      </div>
      <figcaption className="flex flex-col gap-0.5 text-xs">
        <span className="font-semibold">{label}</span>
        <span className="text-muted-foreground">{pictureSize(picture)}</span>
      </figcaption>
    </figure>
  );
}

interface PictureOfFile {
  readonly path: string;
  /** Its old name, where the page says that already. Else the answer can bring one. */
  readonly movedFrom?: string | undefined;
  /** What to say when neither side can be shown. The reason comes after it. */
  readonly otherwise: string;
}

function BothSides({
  value,
  at,
  path,
  movedFrom,
  otherwise,
}: PictureOfFile & {
  readonly value: Readonly<Record<PictureSide, RunFilePicture>>;
  readonly at: number;
}) {
  const oldName = movedFrom ?? value.before.movedFrom;
  const moved = movedFrom === undefined ? howWords(value.before) : "";
  const sides = [
    { side: "before", picture: value.before, path: oldName ?? path } as const,
    { side: "now", picture: value.now, path } as const,
  ].filter(({ picture }) => "data" in picture || picture.noPicture !== "notThere");
  if (!sides.some(({ picture }) => "data" in picture)) {
    const reasons = sides.map(({ picture }) =>
      "data" in picture ? "" : noPictureWords(picture.noPicture),
    );
    const all = [moved, otherwise, ...new Set(reasons)].join(" ").trim();
    return <p className="text-[0.8125rem] wrap-anywhere">{all}</p>;
  }
  const words = `${moved} ${alikeWords(value, { isMoved: oldName !== undefined })}`.trim();
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[0.8125rem] wrap-anywhere empty:hidden">{words}</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-x-3 gap-y-4">
        {sides.map((one) => (
          <Side key={`${one.side} ${at}`} {...one} />
        ))}
      </div>
    </div>
  );
}

/**
 * Both sides of a changed picture. A new one has only "Now" and a deleted one only "Before". It asks
 * for one after the other, and only while it stands there. Give it the `path` as its key.
 */
export function ChangedPicture({
  picture: { ask, news },
  ...file
}: PictureOfFile & { readonly picture: PictureQuestion }) {
  const [both] = useState(() =>
    follower(async () => ({ before: await ask("before"), now: await ask("now") })),
  );
  const { value, problem, at } = useFollowed(both, news);
  if (problem) {
    return (
      <ProblemNote problem={problem}>
        <Button size="small" onClick={both.again}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  if (value === null) {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Looking at the picture…
      </p>
    );
  }
  return <BothSides {...{ value, at }} {...file} />;
}
