# @combraton/runner

## What it is

Runs the steps of a drawing. So far it has only the calls behind which an agent and a run's folder stand.

## How to use it

The app's server will provide `StepRunner` and `RunFolders` from `apps/server/src/combraton/`.

## Rules

- It may import only `@combraton/drawing` of our packages.
- A step without a result is "failed" with a reason, never "done".

## Where things are

- `src/slot.ts`: `StepRunner`, which runs one step with an agent.
- `src/folders.ts`: `RunFolders`, the separate folders of the runs.
- `src/errors.ts`: `RunnerError`, with a sentence for the person.

## How to test it

```sh
pnpm exec vp test run combraton/runner
```
