# @combraton/runner

## What it is

Runs the steps of a drawing. It says what it needs from the app: something that runs one agent, folders to work in,
and memory for the briefs. So far it holds these calls, the events of a run and the fakes for tests. The part that
walks through a drawing is not there yet.

## How to use it

The app's server gives orders to `DrawingRuns` and learns everything else from its `events`. It provides
`StepRunner`, `RunFolders` and `StepMemory` from `apps/server/src/combraton/`.

In a test, use the fakes:

```ts
import {
  FakeDrawingRuns,
  layerFakeDrawingRuns,
  layerFakeRunFolders,
  layerFakeStepRunner,
} from "@combraton/runner/testing";
```

`layerFakeStepRunner(agent)` runs a function of the test in place of an agent. The function can change files, ask
for a permission and crash. `layerFakeRunFolders` makes real folders, without git. The two understand each other's
saved points. With `layerFakeDrawingRuns`, the test pushes events into a run and reads which orders were given.

## Rules

- It may import only `@combraton/drawing` of our packages.
- A step without a result is "failed" with a reason, never "done". A review without a verdict too.
- A crash of an agent is an end of its step, never an error of the call.
- A saved event is never changed. A new field is optional, because old runs do not have it.
- Every `StepRunner` passes `test/slot-suite.ts`. Give `describeSlot` a layer and a way to make a repository.
- `reason` and `message` are sentences for the person. What went wrong underneath goes into `cause`, for the log.

## Where things are

- `src/slot.ts`: `StepRunner`, which runs one step with an agent.
- `src/folders.ts`: `RunFolders`, the separate folders of the runs.
- `src/step-memory.ts`: `StepMemory`, the text that memory adds to a brief.
- `src/runs.ts`: `DrawingRuns`, which runs a whole drawing.
- `src/run-events.ts`: everything that can happen in a run.
- `src/errors.ts`: `RunnerError`, with a sentence for the person.
- `src/migration.ts`: the table of the events.
- `src/testing/`: the fakes.
- `test/slot-suite.ts`: the tests for any `StepRunner`, and what they ask of an agent.

## How to test it

```sh
pnpm exec vp test run combraton/runner
```
