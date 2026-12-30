// What the page of all schedules knows of each computer, from the app's own state.
import { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { notHereYet } from "@combraton/web";
import { scheduleOn } from "@combraton/web/examples/schedules.ts";
import { RegistryContext } from "@effect/atom-react";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { environmentPresentations } from "../state/presentation";
import { allEnvironmentShellsBootstrappedAtom } from "../state/shell";
import { useAllSchedules, useScheduleCount } from "./allSchedules";
import { rowsAtom } from "./allWork";
import { registryWith, work } from "./sidebarExample";

interface Computer {
  readonly phase: "connected" | "offline";
  readonly rows: readonly WorkRow[];
}

type Presentations = ReturnType<typeof environmentPresentations.presentationsAtom.read>;

// Only what the page reads of a computer.
const presentationsOf = (computers: Readonly<Record<string, Computer>>) =>
  new Map(
    Object.entries(computers).map(([id, { phase }]) => [
      EnvironmentId.make(id),
      { connection: { phase }, entry: { enabled: true, target: { label: `the ${id}` } } },
    ]),
  ) as unknown as Presentations;

const plain = work("plain", "plain", 5).row;
const withSchedule = (workId: string): WorkRow =>
  work(workId, workId, 5, { schedule: scheduleOn }).row;

function Says() {
  const { schedules, away, isHere } = useAllSchedules();
  const listed = schedules.map(({ key, connected }) => `${key} ${connected ? "on" : "off"}`);
  const known = isHere ? "known" : "loading";
  return <p>{`${known}, ${useScheduleCount()}: ${listed.join()}; away: ${away.join()}`}</p>;
}

async function said(computers: Readonly<Record<string, Computer>>) {
  const registry = registryWith((seed) => [
    seed(environmentPresentations.presentationsAtom, presentationsOf(computers)),
    seed(allEnvironmentShellsBootstrappedAtom, true),
    ...Object.entries(computers).map(([id, { rows }]) =>
      seed(rowsAtom(EnvironmentId.make(id)), rows),
    ),
  ]);
  await using screen = await render(
    <RegistryContext value={registry}>
      <Says />
    </RegistryContext>,
  );
  return screen.container.textContent;
}

it("counts and lists the same, also of a computer whose connection was lost", async () => {
  expect(
    await said({
      mac: { phase: "connected", rows: [withSchedule("a"), plain] },
      laptop: { phase: "offline", rows: [withSchedule("b")] },
    }),
  ).toBe("known, 2: mac:a on,laptop:b off; away: ");
});

it("names a computer that never said what it has, and does not wait for it", async () => {
  expect(
    await said({
      mac: { phase: "connected", rows: [] },
      laptop: { phase: "offline", rows: notHereYet },
    }),
  ).toBe("known, 0: ; away: the laptop");
});

it("still loads while a computer that is connected has not said what it has", async () => {
  expect(await said({ mac: { phase: "connected", rows: notHereYet } })).toBe(
    "loading, 0: ; away: ",
  );
});
