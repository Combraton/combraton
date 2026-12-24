# @combraton/server

## What it is

Joins drawings, the runner and memory, and answers the calls of the page. So far every call answers that it is not
built yet.

## How to use it

The app's server provides `CombratonServer` once and hands every call of the page to it, in
`apps/server/src/combraton/`.

To build a call, replace its line in `makeHandlers`. Take the services you need there, and provide them in
`apps/server/src/combraton/layer.ts`.

## Rules

- It may import `@combraton/drawing`, `@combraton/runner` and `@combraton/memory`, and nothing from `apps/`.
- The list of calls is `calls` in `@combraton/drawing/views`. Nothing here repeats a name or a type of it.
- Every call fails only with `CallError`: one sentence, and one thing the person can do next.
- The database here is our own file. Never use the tables of the app.

## Where things are

- `src/handlers.ts`: one function for every call.
- `src/combraton-server.ts`: the service and its layer.
- `src/errors.ts`: errors that several calls share.
- `src/migration.ts`: the tables of the server.

## How to test it

```sh
pnpm exec vp test run combraton/server
```
