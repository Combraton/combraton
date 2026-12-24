# @combraton/memory

## What it is

What agents and the person keep between steps and runs, with its source. So far it holds the calls and the tables,
and every call answers that it is not built yet.

## How to use it

`ProjectMemory` is the service. `layerNotBuiltYet` is what the app uses today. `layerEmpty` keeps nothing and finds
nothing, for tests of other packages.

`ask` with `givenTo` also keeps its answer word for word, and `show` gives exactly that back.

## Rules

- It imports none of our packages. That is why it has its own list of who can write a memory. A test in
  `combraton/server` proves that the list has the same agents as a drawing.
- A memory belongs to one project. The ids are unique over all projects.
- No model runs inside memory.
- Only the person makes a memory confirmed.
- What was not searched is said in `notSearched`.

## Where things are

- `src/memory.ts`: the types and the service.
- `src/layers.ts`: the two layers that stand in for it.
- `src/migration.ts`: the tables.

## How to test it

```sh
pnpm exec vp test run combraton/memory
```
