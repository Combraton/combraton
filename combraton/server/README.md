# @combraton/server

## What it is

Joins drawings, the runner and memory, and answers the calls of the page. It is still empty.

## How to use it

The app's server will use it from `apps/server/src/combraton/`.

## Rules

- It may import `@combraton/drawing`, `@combraton/runner` and `@combraton/memory`, and nothing from `apps/`.

## Where things are

- `src/index.ts`: what the app's server may use.

## How to test it

```sh
pnpm exec vp test run combraton/server
```
