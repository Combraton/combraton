# @combraton/memory

## What it is

What agents and the person keep between steps and runs, with its source. It is still empty.

## How to use it

The server will use it from `combraton/server`.

## Rules

- It imports none of our packages.
- No model runs inside memory.

## Where things are

- `src/index.ts`: what the server may use.

## How to test it

```sh
pnpm exec vp test run combraton/memory
```
