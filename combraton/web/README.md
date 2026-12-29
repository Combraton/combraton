# @combraton/web

## What it is

Our screens: the page of a piece of work, the pages of a project, the rows in the sidebar and the panel above the message box.

## How to use it

The app fills two things and puts a screen inside them. `apps/web/src/combraton/host.tsx` does both.

- `Calls` (`src/calls.ts`): one function for each call of `@combraton/drawing/views`. A call with one answer gives a promise that fails with a `CallError`. A watching call takes `(input, onUpdate, onProblem)` and gives the function that stops it. A screen gets them with `useCalls()`. `ConnectedContext` says whether the server can be reached, and a screen whose question failed asks again when it can.
- `Host` (`src/host.ts`): opens a chat, a piece of work or a page of the project, copies text, and gives what only the app has: the page header, the picture of an agent, the chat of a step (all of it, its problems or its messages), what went wrong in a chat, the lines of all chats of a run as one list, whether a window or a menu of the app lies over the page, the versions, a coloured patch and the editors of this computer. `Host.editors` (`src/editors.ts`) is `null` when the page is open on another computer than the server, and then no screen offers to open a file. A screen gets it with `useHost()`.

`useWork`, `useAllWork` and `useAnswer` fetch for a screen. What they give has a `problem` when there is no news, so show it with `ProblemNote`.

## Rules

- It imports only `@combraton/drawing` of our packages, and nothing from `apps/`. The examples page takes the stylesheet of the app, and nothing else.
- Every screen has one folder. Use the parts in `src/parts/` and the colours of the theme (`bg-card`, `text-muted-foreground`), never a colour of your own. Look at light and dark.
- Every colour has a word beside it. Only a command that passed is green: use `stepLook`.
- Plain words on screen: a chat is a "chat". No ids, no dash as punctuation.

## Where things are

- `src/work/`: the page of a piece of work. `work-screen.tsx` puts the places together, `drawing-with-panel.tsx` puts the drawing beside what `src/frame/` says is open, `side-panel.tsx` is the panel on the right, `more-links.tsx` holds what a small window has no room for in the top line, `page-problem.tsx` says that the page lost its connection and since when (`useLost` of `src/parts/lost.ts` tells every part of the page), `archived-note.tsx` says that a work is archived. A normal chat is a drawing with one card (`plain-chat.ts`). The first step that is added to it makes a piece of work out of the chat (`grow-chat.ts` and `use-grow.ts`), and the chat itself stays as it is. `chat-done.tsx` is the card under its last answer: it says only what the app knows.
  - `use-escape.ts` is the one place that decides what Escape does on this page and on the pages of a project, and `src/frame/use-frame.ts` says where it leads. What lies over the page, a menu and a field with words in it come first (`keeps-words.ts`).
- `src/frame/`: the panel beside a drawing. It has two levels: the whole workflow, and one step as a sheet on it (`step-sheet.tsx`). `use-frame.ts` knows which one is open and has every way between them, `hidden.ts` remembers in this browser that the person hid it, `use-held.ts` keeps it open while words in it would be lost, and `use-narrow.ts` says when it lies over the drawing. `use-then.ts` gives the keyboard its place after a change.
  - **A new tab of the whole workflow is a file of its own and one line in `whole-tabs.ts`.** The line says when the tab has something true to show. Without that it does not stand there. Its name is one of `WholeTab` in `src/host.ts`, so the address can name it. `workflow-tabs.tsx` scrolls it and keeps the keyboard in it. A field whose words are saved letter by letter stands in an element with `savedAsTyped`, and one that is sent keeps its words itself (`src/parts/kept-unsaved.ts`).
  - `workflow-page.tsx` shows the same tabs as a page. The switch "Chat" leads there.
- `src/files/`: which files changed, with the lines of each. `files-view.tsx` is the one list, for the tab "Changes" of a run (`changes-tab.tsx`) and for the panel beside a normal chat (`chat-files.tsx`). The words are in `file-words.ts` and `chat-words.ts`.
  - **Nothing asks in a loop.** `follower.ts` asks once for each news of the server (`filesNews` of the run), one question after the other, and only while the page is in sight. `run-files.ts` keeps the answers for as long as the page is open, and the lines of a file are asked for only once somebody opens it.
  - **Nothing moves under somebody who reads.** `steady.ts` keeps the order of the list and puts new files last, and `keep-place.ts` scrolls along when something above grows. It also says who reads: a person who opened a file, scrolled, or has the pointer or the keyboard in the list. A scroll of ours does not count. Whoever only watches has the newest file on top, and nothing scrolls. `step/steady-lines.tsx` lets newer lines of a step wait until the person asks for them.
  - `patch-rows.ts` reads a patch, and `patch-lines-view.tsx` draws it. Green and red stand only there.
  - `open-in.tsx` and `editor-menu.tsx` open a file or the folder in a program of the person, only on a click. The page sends the run or the project and the name that the server gave, never a path of its own. Where nothing opens, the menu says why (`noEditors` of the host).
- `src/result/`: the tab "Result" of a run that is over: the last answer of an agent, the files, and what nobody checked. **It says only what the app knows.** What an agent said is shown as said by it, and `open-points.ts` gives every open point its source.
  - `foot.tsx` stands below the tab and does not scroll with it (`Foot` of its line in `whole-tabs.ts`). Merging is there, because what nobody checked has to stand beside it. The bar under the drawing only leads there.
  - The words of an agent are drawn by `AgentText` of the app, in which nothing loads, links or starts.
- `src/plan/`: the tab "Plan": what is missing, the goal, the name, the commands, the rules, the template, and who changed the drawing (`history.ts`). Something else on the page leads to one of its parts by name (`goToPart`). A command stands there on one line that is cut, and counts as read only once it was opened and every line of it was in clear sight.
- `src/drawing/`: the drawing. `cards.ts` decides what a card says and which one stands out, `looks.ts` with which word and in which look, also after a check of its work, `words.ts` makes the sentences, `places.ts` lays the measured cards out in the rows of `rowsOf`, and `canvas.tsx` puts them on a ground that scrolls. No canvas library.
  - A draft is also changed right there: `tools.tsx` adds steps, `port.tsx` and `arrow-hands.tsx` draw and remove arrows, and `use-hands.ts` joins the pointer and the keys (`edit-keys.ts`). `use-give-up.ts` hears Escape while an arrow is drawn. Every change goes through `edit/use-canvas-edits.ts` to `DrawingStore`, which writes nothing once the drawing is no draft.
  - Every drag, also that of the ground, is one press in `use-press.ts`. It has one way to end, whatever ended it.
  - Where a person moved a card is kept in this browser (`moved-storage.ts`), never in the drawing, for each path under a name of its own (`placesKey`). `moved.ts` counts it from the card's place in the rows, so the rows can change under it.
  - Moving is not changing: `canMove` holds in a run and after it too, `canChange` only in a draft. In a run `kept-apart.ts` moves a card where it would hide another, but never the one in the hand, which finds its place when it is let go. With the keys, Alt is the hand. A drawing of both paths stands in its rows, and nothing moves there.
  - Two paths on one drawing: `two-paths.ts` says which steps they share, `paths-layout.ts` lays both out, `path-cards.ts` makes one drawing of the two runs, `both-canvas.tsx` shows it. `around.tsx` puts the switch, the quiet line and the bars around it. Every start of a new path ends here, through `new-path.tsx`, which also says so. Its cards are named `first:build` or `second:build`, and a shared step keeps its own id.
  - `what-changed.tsx` is the list at the left of a wide drawing of one path. `changes-told.ts` makes its lines, from the call `runLog` as on "All steps" (`changes-log.ts`) and from the state of the steps.
  - `focus-card.ts` gives the keyboard to the card of a step. `use-arrival.ts` does it for a page that leads to the drawing.
- `src/bars/`: the quiet line over the drawing (`drawing-line.tsx`), which takes its own space, and the bar under it. `run-foot.tsx` stands below a panel that covers that bar, and below the whole workflow on its own page, so that Stop and what waits stay in reach. `other-path.tsx` says in both what the path does that is not on the screen, and leads to it. `rule-list.ts` says each rule of the checker in plain words and counts them, `run-words.ts` makes the counts, the time and the cost, and the lines of a run with their links to the steps (`stepsOfNow` in `src/work/reading.ts` says who asks, works or ended, also for the switch "Chat"), and `strip.tsx` and `bar.tsx` are the two frames, `room.ts` says how high they may get, and `use-to-read.ts` knows which commands that Run starts were read: `clear-sight.ts` measures what is in clear sight and asks the browser whether anything lies over it, and `read-commands.ts` counts a line once the same text stood there for a second in one go. The button "to read" leaves out what is in sight now, and Run does not. **A draft does not start while one of its commands was not read:** every way to start it goes through `useStartRun` (`src/work/use-start-run.ts`), which asks `askFirst` and then shows the commands in place of a start. Which bar stands there is decided in `src/drawing/story.tsx`.
- `src/step/`, `src/needs-you/`, `src/errors/`, `src/setup/`: what a click on a card opens, what waits for the person, why a run is paused, and the question before the first run with the page of the project where its answer is changed.
  - `needs-you/request.tsx` is one request with its buttons, for a card, the panel, the list and the log. `shown-answers.ts` says which answers a question has, of a drawing or of an agent, `answer-buttons.tsx` draws them, and `chat-question.tsx` is the same question in the chat of its step.
  - `needs-you/kept-notes.ts` keeps a note or an own answer that is not sent yet, by its request, for every place that shows the same request. As long as it keeps one, the page asks before it closes, also where nothing shows the request (`unsent-words.ts`).
  - `step/chat-tools.tsx` is the row above a chat with its filters and the search. The app finds the lines, because the chat is its own.
  - `step/given.tsx` is the tab "Given": what a step was told, part by part. `given-cards.tsx` makes the cards from what the server knows. `kept-changes.ts` holds what the person changed and has not sent, for as long as the page is open, and warns before it closes. When the new path starts without it, it stays to be read, and `unsent-parts.tsx` shows it. `compare/changes-dialog.tsx` and "Redo this step" (`compare/redo-form.tsx`) send it as a second path, both through `compare/start-path.ts`. Every other way to a new path names what does not go along (`NotAlong` in `compare/changes-list.tsx`).
  - `step/debug-report.ts` writes the text to copy when something went wrong. It goes out of the app, so it holds no keys and no home folder. `step/safe-text.ts` takes them out, here and in the report of a run. A new kind of secret gets a line in `src/secrets.ts` of `combraton/drawing` and a test.
  - `step/all-steps.tsx` shows "Times" on the page "All steps": every step of the run on one line of time. It knows only the latest round of each step.
  - `errors/trouble-words.ts` says what to do next for each reason a run stands still, and what another try does to the files.
- `src/log/`: the page "All steps" as one log of what every agent did, and `step-row.tsx`, the row over it and over the page of each chat. The lines of the chats come from the app (`RunLines` of the host). `log-lines.tsx` makes the lines that stand in no chat, from the call `runLog`, whose last answer `use-run-log.ts` keeps, and `log-end.tsx` what works now, what waits for the person and the end, whose card in `end-card.tsx` stands under a normal chat too.
- `src/edit/`: changing a drawing before its first run, by hand or in words. A click on a card then opens `step-editor.tsx` instead of `src/step/`. `drawing-store.ts` saves every edit at once and keeps undo and redo. When the drawing was changed somewhere else too, `bring-together.ts` joins the two field by field, and what both changed waits for the person. "Go back" after a change in words is offered only until the page is loaded anew.
- `src/compare/`, `src/receipt/`: the other two pages of a piece of work. `compare/branch-dialog.tsx` is "Branch from a step" with its choice of the step, and `compare/another-plan.tsx` opens it from the end of "All steps". `receipt/question-parts.tsx` and `use-asking.ts` are what the three questions share that write outside the run: the merge, the branch and the pull request. `receipt/typed.ts` holds what a person typed in a question for as long as the page is open.
- `src/publish/`: "Keep as a branch" and "Open a pull request". Each call is made in one place, by the last button of its question.
  - `description.ts` writes the receipt as the text of a pull request. **It leaves this computer**, so it is made from the parts of the receipt one by one: a new part of the receipt is not in it until somebody adds it there. Chats, notes of the memory and risks of the merge are not.
  - `hide.ts` takes paths, chat names and keys out of that text, and warns when the person typed one. Its patterns for paths are `src/local-paths.ts` of `combraton/drawing`, which Telegram uses too. `markdown.ts` puts words from outside into code, so that none calls a person or closes an issue.
- `src/project/`: the page of one project (`project-work-page.tsx`, its words in `project-cards.ts`), that of all of them (`projects-page.tsx`, `project-lines.ts`), and the frame of the other pages of a project, which are in `src/memory/`, `src/templates/` and `src/template-edit/`: the top line, the list of what waits beside the page, and what Escape does there.
- `src/keys/`: our keys on a page (`page-keys.tsx`, from the table in `combraton/drawing/src/keys.ts`) and the window "Keyboard". `words.ts` says when a letter belongs to a word and not to a key: in a field, in a chat, and for a second after the field of a word went away.
- `src/folders/`: the part of the storage settings for the folders of old runs. `words.ts` says what would be gone, and which work is ticked at first: only work that is merged.
- `src/memory/`: the notes of a project. `memory-words.ts` holds what a note says about itself, `you-said.tsx` shows the first lines of what the person wrote, `save-note.tsx` is also the dialog behind "Save to memory" under an answer, and `kept-notes.ts` keeps what was typed there until it is saved or cancelled.
- `src/templates/`: the templates page, the dialog behind "New template" with the ways to make one, and the two parts at the end of that page: the person's rules for drawing, and "Before a run" from `src/setup/`. `use-parts.ts` leads to them, and `use-project.ts` asks the server for both at once.
- `src/template-edit/`: a template on the canvas, with the parts of a draft from `src/drawing/`, `src/bars/` and `src/edit/`. They need only `Changes` of `edit/store-state.ts`, not a piece of work. `template-store.ts` holds the changes, `open-templates.ts` keeps them for this window until they are saved, and `Host.LeaveGuard` asks before they are lost. A template is one page in the browser's history, whichever step is open, and `Host.leaveTemplate` goes out of it for good.
- `src/start/`: the upper part of the message box's frame with the ways to a drawing, the title over it, the page "Open a project", why a goal is not sent, and what stands over a drawing while an agent makes it. `takes-place.tsx` names the draft that a new goal replaces (`src/bars/change-goal.tsx` is the button for it, and the app keeps that draft beside the message box). `choose-folder.tsx` stands there while the chat has no project, and `folder-line.tsx` names the folder of a new chat. While a template is chosen the app hides the message box.
- `src/sidebar/`: how a row of the sidebar looks, for a chat and for a workflow (the app does the archiving and offers Undo), which rows are folded under "Earlier", and `notices.ts`, when a person who looks elsewhere is told, and in which words.
- `src/parts/`: button, badge, state word, dialog and the other small parts. `page.tsx` is the ground, the column and the title of every page that is not a drawing. `kept-unsaved.ts` keeps what was typed and not saved when a page is left, and makes the browser and the desktop app ask before it is lost. `useWarnBeforeClose` does that for a field whose words go when it closes.
- `examples/`: recorded work in every state, with a fake server and a fake app. Each part of the product has a file: `start.ts`, `follow.ts`, `compare.ts`, `publish.ts`, `memory.ts`, `questions.ts` (what asks in words), `projects.ts` (one project, and all of them), `changed-files.ts`, `results.ts` (what came out of a run) and `two-paths.ts` with `shared-check.ts`. `start.ts` takes its states from `start-states.ts`, `edit.ts`, `template-states.ts`, `rules-states.ts` and `setup-states.ts`. In `edit.ts` the server keeps what it is sent, so editing can be tried.

## How to test it

```sh
pnpm exec vp test run combraton/web
```

What needs a real browser (the keyboard, focus and what fits on a screen) is tested on the same examples in `apps/web/src/combraton/*.browser.test.tsx`. `liveExample.tsx` there lets a test send updates and see what a button sent.

The keys 1 to 9 answer only the request that has the keyboard (`src/needs-you/answer-key.ts`): mark a new place that holds requests with `data-answers`.

Look at the screens without a server. The page prints its address, and `&dark` in the address makes it dark:

```sh
pnpm --filter @combraton/web examples
```

To add an example, change only the file of its part. `works` holds pieces of work, `pages` gives more names to a page such as the memory, and `answers` replaces any call for one example. `examples/lane.ts` has answers that fail (`fails`), wait (`slowly`) or change (`oneByOne`).

Take a picture of one example. Its name is the one on the left of the page, and `chat` is a name too:

```sh
node combraton/web/examples/picture.ts question question.png --dark --width 1440 --page needsYou --step window
```
