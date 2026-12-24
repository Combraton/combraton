# @combraton/web

## What it is

Our screens: the page of a piece of work, the pages of a project, the rows in the sidebar and the panel above the message box. Most places are still empty and say what comes there.

## How to use it

The app fills two things and puts a screen inside them. `apps/web/src/combraton/host.tsx` does both.

- `Calls` (`src/calls.ts`): one function for each call of `@combraton/drawing/views`. A call with one answer gives a promise that fails with a `CallError`. A watching call takes `(input, onUpdate, onProblem)` and gives the function that stops it. A screen gets them with `useCalls()`.
- `Host` (`src/host.ts`): opens a chat, a piece of work or a page of the project, copies text, and gives the parts that only the app has: the page header, the picture of an agent, the chat of a step and a coloured patch. A screen gets it with `useHost()`.

`useWork`, `useAllWork` and `useAnswer` fetch for a screen. What they give has a `problem` when there is no news, so show it with `ProblemNote`.

## Rules

- It imports only `@combraton/drawing` of our packages, and nothing from `apps/`. The examples page takes the stylesheet of the app, and nothing else.
- Every screen has one folder. Use the parts in `src/parts/` and the colours of the theme (`bg-card`, `text-muted-foreground`), never a colour of your own. Look at light and dark.
- Every colour has a word beside it. Only a command that passed is green: use `stepLook`.
- Plain words on screen: a chat is a "chat". No ids, no dash as punctuation.

## Where things are

- `src/work/`: the page of a piece of work. `work-screen.tsx` puts the places together, `side-panel.tsx` is the panel on the right.
- `src/drawing/`, `src/step/`, `src/needs-you/`, `src/errors/`, `src/setup/`, `src/edit/`: the places on the drawing.
- `src/compare/`, `src/receipt/`: the other two pages of a piece of work.
- `src/project/`: the frame of `src/memory/` and `src/templates/`.
- `src/start/`: the panel above the message box.
- `src/sidebar/`: the rows in the sidebar.
- `src/parts/`: button, badge, state word, dialog and the other small parts.
- `examples/`: recorded work in every state, with a fake server and a fake app.

## How to test it

```sh
pnpm exec vp test run combraton/web
```

Look at the screens without a server. The page prints its address, and `&dark` in the address makes it dark:

```sh
pnpm --filter @combraton/web examples
```

Take a picture of one example. The names are in `examples/works.ts`, and `memory`, `templates`, `rules`, `start`, `chat` and `parts` are names too:

```sh
node combraton/web/examples/picture.ts question question.png --dark --width 1440 --page needsYou --step window
```
