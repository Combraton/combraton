// Which drawing the agent of a chat about a workflow read last. A proposal is a change of that one, and
// the agent never says which one it was. Only in memory: after a start of the app it reads again.
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

import { countParts } from "./others-words.ts";

/** A drawing at one moment: that of a run, or without one the work's own. */
export interface ShownDrawing {
  readonly runId: string | null;
  /** The number that a change of it has to name. */
  readonly number: number;
}

interface Reading extends ShownDrawing {
  readonly parts: ReadonlySet<number>;
  readonly count: number;
}

/** What each chat about a workflow has read of the drawings. */
export class ShownDrawings extends Context.Service<
  ShownDrawings,
  {
    /** Notes that a part of a drawing was given to the agent. Another drawing begins from none. */
    readonly note: (chatId: string, shown: ShownDrawing, text: string, part?: number) => void;
    /** The one that the agent read last. `null` when it did not read all of its parts. */
    readonly lastOf: (chatId: string) => ShownDrawing | null;
  }
>()("@combraton/server/shown-drawings/ShownDrawings") {}

const make = () => {
  const last = new Map<string, Reading>();
  return ShownDrawings.of({
    note: (chatId, { runId, number }, text, part = 1) => {
      const before = last.get(chatId);
      const isSame = before?.runId === runId && before.number === number;
      const parts = new Set(isSame ? before.parts : []).add(part);
      last.set(chatId, { runId, number, parts, count: countParts(text) });
    },
    lastOf: (chatId) => {
      const reading = last.get(chatId);
      if (reading === undefined || reading.parts.size < reading.count) return null;
      return { runId: reading.runId, number: reading.number };
    },
  });
};

/** One for the whole app: the tool that reads and the tool that proposes have to share it. */
export const layerShownDrawings = Layer.sync(ShownDrawings, make);
