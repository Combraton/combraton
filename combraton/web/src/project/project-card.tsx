// A piece of work, or a chat, as a card on the page of its project.
import { asSentence } from "@combraton/drawing";
import { ArrowRightIcon } from "lucide-react";

import { useHost } from "../host.ts";
import { SmallPicture } from "../parts/steps-picture.tsx";
import { dots, type StateLook } from "../parts/state-word.tsx";
import { dayWords } from "../sidebar/time-words.ts";
import type { DrawnSmall } from "./drawn-small.ts";
import type { ProjectCard } from "./project-cards.ts";

/** The state in words with its dot. It is a ring where something ended and nothing was proved. */
function CardState({ word, tone, isOver }: StateLook & Pick<ProjectCard, "isOver">) {
  const dot = isOver && tone === "quiet" ? "border-2 border-line-loud" : dots[tone];
  return (
    <p className="flex items-start gap-1.75 text-[0.8125rem] font-semibold">
      <span aria-hidden className={`mt-[0.35em] size-2.25 shrink-0 rounded-full ${dot}`} />
      <span className="min-w-0 wrap-anywhere">{word}</span>
    </p>
  );
}

const card =
  "relative z-10 border bg-card text-card-foreground shadow-card has-focus-visible:ring-2 has-focus-visible:ring-ring";
// The whole card can be pressed, and a screen reader hears only the name as its button.
const opens =
  "cursor-pointer rounded-sm text-start font-bold wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-[inherit]";
const place = "flex h-24 shrink-0 self-center";

function useOpen({ kind, id }: ProjectCard) {
  const { openWork, openChat } = useHost();
  return () => (kind === "work" ? openWork(id) : openChat(id));
}

const plain = ({ steps, loops }: DrawnSmall): DrawnSmall => ({
  steps: steps.map((step) => ({ ...step, tone: null })),
  loops,
});

/** Work that ended: its picture, how it stands, when, and one line of what came out of it. */
export function EarlierCard({ one, now }: { readonly one: ProjectCard; readonly now: number }) {
  const { title, look, at, result, drawing } = one;
  const open = useOpen(one);
  return (
    <li
      data-earlier={one.id}
      className={`${card} flex min-w-0 flex-col gap-1.5 rounded-2xl px-4 py-3.5 hover:border-line-loud`}
    >
      <div className={`${place} w-33 max-w-full`}>
        {drawing ? <SmallPicture drawing={plain(drawing)} /> : null}
      </div>
      <h4 className="text-[0.90625rem] leading-[1.3]">
        <button type="button" onClick={open} className={`${opens} line-clamp-3`}>
          {title}
        </button>
      </h4>
      <CardState {...look} isOver />
      <p className="line-clamp-3 text-[0.8125rem] wrap-anywhere text-muted-foreground">
        <time dateTime={at}>{dayWords(at, now)}</time>
        {result === null ? null : `. ${asSentence(result)}`}
      </p>
    </li>
  );
}

/** Work that waits, goes on or was not run yet: large, with its goal and the colours of its steps. */
export function NowCard({ one }: { readonly one: ProjectCard }) {
  const { title, look, goal, drawing } = one;
  const open = useOpen(one);
  return (
    <div
      data-now={one.key}
      className={`${card} flex w-full flex-wrap items-center gap-x-5.5 gap-y-2 rounded-2xl border-primary/45 px-5 py-4.5 hover:border-primary`}
    >
      <div className={`${place} w-33 max-w-full`}>
        {drawing ? <SmallPicture drawing={drawing} /> : null}
      </div>
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
        <h4 className="text-lg leading-[1.3]">
          <button type="button" onClick={open} className={`${opens} line-clamp-3`}>
            {title}
          </button>
        </h4>
        <CardState {...look} isOver={false} />
        {goal === null ? null : (
          <p className="line-clamp-3 text-sm wrap-anywhere text-muted-foreground">{goal}</p>
        )}
      </div>
      <span
        aria-hidden
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
      >
        Open
        <ArrowRightIcon className="size-4" />
      </span>
    </div>
  );
}
