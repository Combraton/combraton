// Stories by chance, with fixed seeds: I edit, others edit, news is late, answers get lost.
import { describe, expect, it } from "@effect/vitest";

import { type Chance, chance, edit, loose } from "./drawing-chance-testkit.ts";
import type { DrawingStore } from "./drawing-store.ts";
import { server, state, tick } from "./drawing-store-testkit.ts";

type Server = ReturnType<typeof server>;

function decide(store: DrawingStore, pick: Chance) {
  const [clash] = store.read().both;
  if (!clash) return;
  if (pick(2) === 0) store.keepMine(clash);
  else store.takeTheirs(clash);
}

const happenings: readonly ((there: Server, store: DrawingStore, pick: Chance) => void)[] = [
  (_, store, pick) => store.change(edit(pick)),
  (_, store, pick) => store.change(edit(pick), { key: `field ${pick(2)}` }),
  (_, store, pick) => store.change(edit(pick), { key: `field ${pick(2)}` }),
  (there, _, pick) => there.other(edit(pick)),
  (there, _, pick) => there.quietly(edit(pick)),
  (there) => there.deliver(),
  (there) => there.push(),
  (there) => there.mode("savedButNoAnswer"),
  (there) => there.mode("down"),
  (there) => there.mode("ok"),
  (_, store) => store.undo(),
  (_, store) => store.redo(),
  (_, store) => store.leaveField(),
  (_, store, pick) => decide(store, pick),
];

// The line is good again, all news arrives and all there is to decide gets decided.
async function settle(there: Server, store: DrawingStore, pick: Chance) {
  there.mode("ok");
  for (let turn = 0; turn < 40; turn += 1) {
    there.deliver();
    there.push();
    await tick();
    decide(store, pick);
    await store.retry();
    await tick();
  }
}

async function story(seed: number) {
  const pick = chance(seed);
  const there = server();
  if (seed % 2 === 0) there.answerFirst();
  const store = there.open();
  for (let turn = 2 + pick(12); turn > 0; turn -= 1) {
    happenings[pick(happenings.length)]?.(there, store, pick);
    await tick();
    expect(loose(store.read().mine), `seed ${seed}`).toEqual([]);
  }
  await settle(there, store, pick);
  expect(store.read().both, `seed ${seed}`).toEqual([]);
  expect(store.read().mine, `seed ${seed}`).toEqual(there.now());
  expect([null, "Saved."], `seed ${seed}`).toContain(state(store));
  expect(loose(there.now()), `seed ${seed}`).toEqual([]);
}

describe("stories by chance", () => {
  it("end with the page and the server alike, and no arrow to a step that is gone", async () => {
    for (let seed = 1; seed <= 600; seed += 1) await story(seed);
  });
});
