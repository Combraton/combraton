# @combraton/runner

## What it is

Runs the steps of a drawing, one after the other or side by side, until it is finished or needs the person. It says
what it needs from the app: something that runs one agent, folders to work in, memory for the briefs, and an engine
that goes on after a restart.

## How to use it

The app's server gives orders to `DrawingRuns` and learns everything else from its `events`. It provides
`StepRunner`, `RunFolders` and `StepMemory` from `apps/server/src/combraton/`.

`layerDrawingRuns` is the real one. It needs a `RunEngine`, `layerRunWork`, `layerRunLog`, the three above and a
`CommandEnvironment` for the commands of the person.

After a start of the app, call `start` again for each open run. It goes on from its saved events, also when the engine
had put it to sleep or given it up.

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
saved points. `layerRunEngineInMemory` and `layerRunLogInMemory` run whole drawings without a database: build them
again on the same map for a restart. With `layerFakeDrawingRuns`, the test pushes events into a run and reads which
orders were given.

## How a run goes

The saved events are the only truth. Each move reads them, decides what comes next from them and the drawing alone,
does it and saves new events. So a move that was cut off can be made again.

- Steps that only read and are ready together work side by side. Everything else works alone.
- What a reader changed is undone when the last reader beside it has ended. A file that two readers can have changed
  is named for both, because nobody can tell whose it was.
- A failed check or an unhappy review goes back along its loop, at most `max` times: 2 means 3 rounds. After that the
  run pauses with `loopLimit`. The agent goes on in its own chat.
- Without a loop, a failed check pauses the run. So does a command that could not run at all, also with a loop, because no
  agent can mend that. A review is then only an opinion, and the next steps can read it.
- After a pause the person goes on or wants a redo. To go on past a check or a review lets it through. A redo with a
  note sends the work back to the loop's target, or to the nearest agent before it, and the loop counts from zero.
- A redo of an agent's step starts from the files before it, in a new chat. Only an agent that may change files goes
  back: a check, a review and a reader run again on the files as they are, because the person may have mended them.
- A redo of a stopped agent step puts the files back to before the step, also what the person changed since.
- A redo of a round whose agent could not start goes back to the files as they were just before that start.
- What must change stays in the brief of a step until a round that was told so is done, also after a stop or a redo.
  One check or review that sends back is told whole. Several at once have 20,000 letters together: the long ones share evenly what
  the short ones leave, and "[cut here]" stands where something is missing. Of an output the end stays, of a review the beginning.
- **What the person says reaches every agent that works after it**, in their own words and in its order: a note at the start of
  a second path, at a redo or to go on after a pause, a question that they answer or send back, and what they write in the chat
  of a step while its agent works. `said` in the history of a run (`src/said.ts`) is the one place that collects it. The brief
  tells it once, in one block after the text of the step and after what a review wants changed, because small models follow what stands last. It says that these
  words count where they differ from the goal or from the text of the step, and to which step they were said. A review is told
  the same again where it judges. A step gets what was said to it in full, the others at most 4,000 letters of a text.
- What the steps before a step hand on has at most 4,000 letters each, and about 50,000 together, so that the message does not get too long.
  When it is more, the oldest are cut first, and "[cut here]" stands where something is missing. Steps with an arrow straight to this one
  are not cut for that, unless they alone hand on more than 50,000: then the long ones share evenly what the short ones leave. Of each
  text at least 1,000 letters stay, of a command the last ones, also when it is a little more than 50,000 then. What the person left out
  takes no room, and what they wrote anew is never cut. Our own sentence about a command is not cut and not counted.
- The app refuses a message of more than 120,000 letters. So the run counts before an agent starts, in the same way as the app
  (`src/too-long.ts`), and pauses with `agentFailed`. The sentence says how long it is and what the person can shorten. Nothing is cut
  for that. The step has not begun then, so its text can still be changed in the drawing. A start that was announced before a stop
  of the app is not counted, because its agent may be at work already.
- What the person writes in the chat of a step after the step has ended is not told to anybody else, and neither is what they
  write in the chat of a sub agent.
- `given` in the input of a run changes what one step is told, in every round and after a restart. No other step is told it, also not
  the review that judges this step. A part that was written anew is newer than the words of the first path, and older than the note.
  A changed hand-off stands for the result that was taken over: once that step runs again on this path, its new result is told.
  A step with another goal or another text is told that these words hold only for this try, and to write no note about them.
- An agent that takes over after a crash gets the brief of its round, and in it also what the person wrote to the one before it.
  The later steps hear what was said to both, also when the app stopped in between.
- A question is never the person's words, only the answer is. So the brief quotes the question on one line.
- A brief says how to tell this work from what the person had not committed: `git diff refs/combraton/start -- .` in the folder of
  the run. All else is the person's, also in the same file, and is neither removed nor a reason to send work back. It names at
  most ten files that held such work, but does not lean on the names. A file that was never added to git looks new in `git status`
  and deleted in that comparison, so the brief also has a command that lists all files of the start, and one that compares such a
  file. When the work began in a chat the brief only says that nothing goes away for not belonging to the step, because the open
  work can be that of the chat, and what a review has to judge.
- A step that goes on in a chat that was deleted starts a new one.
- A second path goes on in a copy of a chat. Claude, Codex and MiniMax copy the chat itself, with every command in it.
  Antigravity cannot copy one, so Gemini gets the earlier chat as a text in its first message: what was asked, done and
  answered, and where to read more of it. The same goes for a copy of a turn that failed or was stopped.
- A check ends with its command. What the command left running is stopped then. A check gets the environment of the
  app without what is only for the app.
- **A command that was at work when the app stopped** starts again by itself at the next start, in the same round, with a
  second `stepStarted`. One that `riskyCommand` calls risky, or that comes right after a question, does not: nobody knows
  how far it came. The run pauses with `restarted`, and only the person starts it once more. The same when a command ended
  and its end could not be saved.
- **A command ends with the app, also when the app is killed** (`kill -9`). A small shell waits beside it, in its process group,
  at a pipe that only the app holds open. When the pipe closes, it stops the group, and what is left of it a second later for
  good. So the second start of a command is alone. A program that leaves the group is not reached, as with **Stop**. A
  polite stop ends the small shell too, so a command that ignores it can outlive a kill of the app within the 3 seconds after
  **Stop**. On Windows nothing waits: there the first command can still be at work beside the second.
- **`! (<command>` and `)` on a new line**, as "Fix a bug" has it, passes when the command fails. `cmd.exe` on Windows cannot
  read that, so there the runner runs only the command inside and turns its exit code round.
- **A command of several lines** runs on Windows as one line, because `cmd.exe` stops at the first line break. `src/one-line.ts`
  joins the lines that surely mean the same then. All others end with an error, for example a block, `set -e` or `%NAME%`.
  So does a command, also of one line, with a sign outside double quotes that only `sh` knows: `;` between commands, `#`, `$NAME` or a backtick.
  Text with such a sign has to stand in double quotes. `set CI=true;npm test` runs, because it looks like `set PATH=a;b`.
  A batch file that ends with a plain `exit`, and not `exit /b`, ends the whole command, so the lines after it do not run.
- **What a command prints while it works is only in memory** (`ChecksAtWork`), the end of it, at least 128 K letters. The runner
  writes there and waits for nobody who reads. It is gone when the end of the check is saved, and after a restart.
  When the command is stopped, what it had printed is saved from there, as the end of the check, with a line that says by what:
  the person, or the end of the run, which can also come from a schedule.
- The end of a check names the files before and after its command, before the next step can start. When nobody can look, the
  names are missing and the run goes on.
- Words of other agents and output of commands stand between marks in a brief. The marks hold a word that differs
  for each brief, so nobody can write a text that looks like a task of ours.
- Every agent is asked for `notChecked`: what it could not look at or check. The steps after it are told, before its last words.
  It changes no move: an approval goes on. A step that began before an update hands back no such list, and an empty one says
  that the agent looked at all of it.
- Every agent is asked for `made` too: each file that it made or changed outside of the folder of the run. It does so only when
  its step, the goal or the person asks for exactly that. Nothing outside is saved, undone or merged by the app.
- An agent that crashed gets one successor in a new chat, from the files before the step. A second crash pauses.
- An agent without a login or over its limit pauses the run at once. That is not a crash. MiniMax asks again for about
  40 seconds before that, because it can also be busy for a moment.
- MiniMax gets all tools of the app from the start, because its pages name no way to look for them later. The price is
  about 95,000 characters more in each of its requests.
- The person can end a run from the first second, also before its first event. They wait at most 3 seconds for the
  agents to stop. An agent that is slower is stopped in the background. When the app closes before that agent got its
  stop, nobody stops it after the restart: it ends its turn in the folder of the run, and nothing of it is saved.
- "stepStarting" is saved before each start of an agent. When nothing follows it, the app stopped at that moment: the
  move is made again with the same key, so the same agent goes on, and no file is put back under it.
- **What has begun can never be changed, what has not begun can.** `changePlan` gives a run a whole new drawing, also while it
  waits, is paused or has finished. `hasBegun` in `src/plan.ts` is the one place that says what has begun: a step whose start
  was announced once, or that was taken over. It stays begun when the work goes back to it, and when its agent could not start.
  Such a step, its place and the loops from it stay as they are.
- A change names the drawing that the person looked at, by its number (`plan` in the history). It is refused with one sentence,
  and nothing is saved, when the drawing is another one by now, when a step that has begun would change, when the checker finds
  something new that must be mended, and after "ended". What the drawing of now has wrong already does not count.
- **A move saves what it decided only when the drawing is still the one it looked at** (`src/save-move.ts`). The log looks and
  saves in one go. Else nothing is saved or started, and the next move decides anew. How a step ended or failed is no decision:
  once the step has begun, that is always saved. So nothing runs twice by itself because somebody changed the drawing.
- Older events are read with the drawing that held then. Reading them with the drawing of now gives the same, because what has
  begun is the same in both.
- **Only "wentOn" may follow "finished"**, and nothing follows "ended". The run goes on in the same folder with a new drawing or
  the same one. What the person had allowed for the run ended with it. An engine never opens again what came to its end, so
  each part of a run is a new one there (`part` in `RunInput`). A part that is not the newest does nothing any more.
- What the person says with a change counts like everything they say: each agent that starts after it is told.
- A mistake in our own code pauses the run with a sentence for the person. It never ends it without a word.
- **A command can be allowed for the whole run.** The same command in the same folder, sign by sign, is then not asked again
  in any step and round. One that comes with a reason when the other had none is not the same, but the words of a reason are not compared. The app says yes, and saves "allowedByItself" before it does. `src/permissions.ts` reads what is
  allowed from the events of this run alone, so it holds after a restart, and neither another run nor a new path has it. The
  person can take it back. It says nothing about the files: the same command does something else when a script that it
  starts was changed meanwhile.
- Only a command that is known as a whole can be allowed like that (`wholeCommand` of a request). Codex sends the command and its
  folder, and for Claude Code a hook names the folder, but only when it asks for every command. MiniMax does not say in which folder a command runs, and Gemini can cut it, so
  there the person is asked each time.
- The app says no yes by itself for a step that the person has stopped. An answer that has not reached the agent after 10 seconds
  counts as lost: the person is told, or asked when it was a yes of the app. Each run has two rows for this. `answers`
  is for the answers of the person, one after the other until each has arrived. `decisions` is held only for a moment, so "Stop", "Take
  back" and "End the run" never wait for an agent that hangs.
- When the log of a run cannot be read, "End the run" fails, but it still stops the agents that this process waits for (`agents` in
  `src/at-work.ts`). After a restart nothing waits for them until the log can be read.
- A yes counts as given when the runner has taken it. When it is lost after that, nobody tells us, so the record keeps it.
- A question of the drawing can end the run or send the work back with a note. That does not count for the loop.

## When the version test fails

The engine keeps each open run by replaying the code that the run was started with. Only `src/run-drawing.ts` and
`drawingWorkflows` in `apps/server/src/combraton/drawingWorkflow.ts` run inside it. Everything else, also every rule
above, can change at any time: it is read anew with each move.

`drawingWorkflow.test.ts` fails when that code changes. Then:

1. Try to undo it. A new rule belongs into `next-move.ts` or `run-work.ts`, and needs no new version.
2. If only names or the form changed and the same moves and waits happen in the same order under the same names, put
   the new hash in the test for the same version.
3. Otherwise copy the old code, keep it in `drawingWorkflows` with its old number, add the new one with
   `DRAWING_VERSION` one higher, and add its hash. Remove an old version only when no run of it can be open any more.

## Rules

- It may import only `@combraton/drawing` of our packages, and `HostProcess` of `@combraton-base/shared`. Only `src/too-long.ts` takes
  more: the longest message of the app from `@combraton-base/contracts`, and how the app writes out a quote before it counts.
- A step without a result is "failed" with a reason, never "done". A review without a verdict too.
- A crash of an agent is an end of its step, never an error of the call.
- A saved event is never changed. A new field is optional, because old runs do not have it.
- Every `StepRunner` passes `test/slot-suite.ts`. Give `describeSlot` a layer and a way to make a repository.
- `reason` and `message` are sentences for the person. What went wrong underneath goes into `cause`, for the log.

## Where things are

- `src/slot.ts`: `StepRunner`, which runs one step with an agent.
- `src/folders.ts`: `RunFolders`, the separate folders of the runs. `compare`, `linesOf` and `patchesBetween` say what differs
  between two saved points, or between one and the files as they are now. `pictureOf` gives a changed picture at one of the two.
  They change nothing, so they may be asked while an agent works.
- `src/permissions.ts`: what the person allowed for a whole run, and the yes that the app gives because of it.
- `src/step-memory.ts`: `StepMemory`, the two texts that memory adds to a brief: what the person confirmed, and what
  only agents said.
- `src/brief.ts`: what an agent is told. `src/hand-offs.ts`, `src/complaints.ts` and `src/too-long.ts` say how much of it.
- `src/runs.ts`: `DrawingRuns`, which runs a whole drawing.
- `src/run-events.ts`: everything that can happen in a run. `src/app-closed.ts`: when the app was closed while an agent worked,
  which the events by which that agent is heard of again say in `appClosed`. An event of another step says it too, because that agent
  can be silent until the app is closed once more. What the person does between two such times has no field for it yet.
- `src/drawing-runs.ts`: the orders of the person. `src/change-plan.ts`: the one that changes the drawing or goes on after the end. `planEventFor` there says without doing it whether a change would be taken.
- `src/run-engine.ts`: `RunEngine`, and how a part of a run starts in it.
- `src/plan.ts`: what has begun, and the run with another drawing.
- `src/run-drawing.ts`: the small loop inside the engine.
- `src/run-work.ts`: makes one move. `src/run-step.ts` does the part with an agent, `src/run-own-step.ts` a check or a question,
  `src/run-check.ts` the command itself, with `src/one-line.ts` for Windows. `src/save-move.ts` saves what a move did.
- `src/run-files.ts`: the files before and after a step. `src/wait-for-agent.ts`: an agent from its start to its end.
- `src/at-work.ts`: who is at work now, how it is stopped and by what, and what all runs share. `src/one-by-one.ts` is a row for each run.
- `src/checks-at-work.ts`: `ChecksAtWork`, what the commands of checks have printed until now. It comes with `layerRunWork`.
- `src/history.ts`: reads where a run is from its events, with `src/step-history.ts` for one step. `src/next-move.ts` decides what comes next.
- `src/brief.ts`: what an agent is told. `src/hand-offs.ts`: what the steps before it hand on. `src/given.ts`: the same part by part,
  for the page. `src/new-texts.ts`: what the person changed of it (`given` in `RunInput`). `src/answer.ts`: what it hands back.
- `src/run-log.ts`: saves and follows the events.
- `src/errors.ts`: `RunnerError`, with a sentence for the person.
- `src/migration.ts`: the table of the events.
- `src/testing/`: the fakes, and how the runner reads a run, for a test that compares another reader with it.
- `test/slot-suite.ts`: the tests for any `StepRunner`, and what they ask of an agent.

## How to test it

```sh
pnpm exec vp test run combraton/runner
```
