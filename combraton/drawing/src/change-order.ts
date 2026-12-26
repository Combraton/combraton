import { doing, type Doing, type Drawings, type Pair, type Said } from "./change-words.ts";
import { isCheck, isWriter, stepsBefore, type StepsBefore } from "./order.ts";
import type { Step } from "./workflow.ts";
import { capital } from "./words.ts";

type Relation = "before" | "after" | "while";
interface Moved {
  readonly one: Pair;
  readonly other: Pair;
  /** Where the first now stands to the second. */
  readonly now: Relation;
}

function relation(order: StepsBefore, one: Step, other: Step): Relation {
  if (order.get(other.id)?.has(one.id)) return "before";
  return order.get(one.id)?.has(other.id) ? "after" : "while";
}

const opposite = { before: "after", after: "before", while: "while" } as const;

// Whom the sentence is about when either could have moved: rather the review than the work.
const kindsThatMove = ["review", "check", "question", "agent"];
const rank = ([step]: Pair) => kindsThatMove.indexOf(step.kind);

function allMoves({ before, after, pairs }: Drawings): readonly Moved[] {
  const [then, now] = [stepsBefore(before), stepsBefore(after)];
  return pairs.flatMap((one, index) =>
    pairs.slice(index + 1).flatMap((other): Moved[] => {
      const next = relation(now, one[1], other[1]);
      return relation(then, one[0], other[0]) === next ? [] : [{ one, other, now: next }];
    }),
  );
}

// "Codex now checks before Claude builds", or with names: '"Read the plan" now comes after "Build it"'.
function orderSentence(me: Doing, they: Doing, now: Relation): string {
  const together = now === "while";
  const start = `${capital(me.who)} now ${me.does ?? (together ? "runs" : "comes")} ${now}`;
  if (they.does === null) return `${start} ${they.who}${together ? " runs" : ""}`;
  return `${start} ${they.who === me.who ? "it" : they.who} ${they.does}`;
}

/** What is different in the order: "Codex now checks before Claude builds". One for each moved step. */
export function describeOrderChanges(drawings: Drawings): readonly Said[] {
  const said: Said[] = [];
  let moves = allMoves(drawings);
  while (moves.length > 0) {
    const counts = new Map<Pair, number>();
    for (const pair of moves.flatMap(({ one, other }) => [one, other])) {
      counts.set(pair, (counts.get(pair) ?? 0) + 1);
    }
    const count = (pair: Pair) => counts.get(pair) ?? 0;
    const [mover] = drawings.pairs.toSorted(
      (one, other) => count(other) - count(one) || rank(one) - rank(other),
    );
    if (mover === undefined) break;
    const own = moves
      .filter(({ one, other }) => one === mover || other === mover)
      .map(({ one, other, now }) =>
        one === mover ? { to: other[1], now } : { to: one[1], now: opposite[now] },
      );
    const best = own.find(({ to }) => (isWriter(mover[1]) ? isCheck(to) : isWriter(to))) ?? own[0];
    if (best === undefined) break;
    said.push({
      weight: 65,
      sentence: orderSentence(
        doing(mover[1], drawings.after),
        doing(best.to, drawings.after),
        best.now,
      ),
      aboutProof: isCheck(mover[1]) || isCheck(best.to),
    });
    moves = moves.filter(({ one, other }) => one !== mover && other !== mover);
  }
  return said;
}
