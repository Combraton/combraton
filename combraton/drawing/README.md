# @combraton/drawing

## What it is

What a drawing is: its written format, its checker, and the shapes that the page and the server send to each other.
It is a package of its own because the page may import only this one of our packages.

## How to use it

```ts
import { checkWorkflow, rowsOf, type Workflow } from "@combraton/drawing";
import { applyWorkUpdate, calls, type WorkView } from "@combraton/drawing/views";
```

**Reading a file or an agent's answer:** parse the JSON and give it to `checkWorkflow`. It refuses a field that the
format does not have and names it, so nothing hidden can come with a drawing. Do not decode it with the `Workflow`
schema yourself, and do not send it to the server unchecked: a schema silently drops the fields it does not know.

**A screen that follows a piece of work:** start with `null` and give every answer of `watchWork` to
`applyWorkUpdate`. The first one is the whole work, the later ones only what changed. `applyWorkListUpdate` does the
same for the list in the sidebar.

`checkWorkflow` knows only rule 0 so far, `fillBlanks` fills in nothing, and `fixProblem`, `describeChange` and
`builtInTemplates` have nothing to give yet.

## Rules

- It imports none of our packages and nothing of Node, because it also runs in the browser.
- What goes over the wire is an Effect Schema with a type of the same name.
- Times are ISO texts, money is US dollars, and `null` means "known to be nothing".
- Every call between page and server is in `calls`, once. A new call is one line there. The wire and the rights follow
  from it, and the types then ask for a handler in `combraton/server`.
- Only a command that passed sets `proved`.

## Where things are

- `src/workflow.ts`: the written format and `Template`.
- `src/check.ts`: the checker, its problems and rule numbers.
- `src/rows.ts`: which steps stand side by side.
- `src/change.ts`: filling in blanks, mending a problem, and saying what an edit changed.
- `src/templates.ts`: the templates that come with the app.
- `src/views/`: what page and server say to each other, one file per subject. `calls.ts` is the list of calls.
- `test/examples.ts`: one full example of everything on the wire.

## How to test it

```sh
pnpm exec vp test run combraton/drawing
```
