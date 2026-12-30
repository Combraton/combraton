# @combraton/server

## What it is

Everything between the page and the runner. It saves each piece of work, its drawing and its runs in our own database,
hands orders to the runner, turns what happens there into what the page shows, and sends the page what changed.

Built: works, their drawings by hand and by agents, templates, runs with their questions and pauses, a second path, the
comparison of both, merging, the details of a step, the rounds in its chat, the receipt, the result of a run, the setup of a project, its drawing rules and its
memory, and a schedule for a whole workflow. The four calls for Telegram are answered in
`apps/server/src/combraton/telegram.ts`, which stands beside this package.

## How to use it

The app's server provides `CombratonServer` once, in `apps/server/src/combraton/layer.ts`, and hands it every call
of the page but the four for Telegram. The layer needs our database, `Projects` (where the files of a project are), `ReadyAgents` (which agents can
work now, and with which models), `Chats` (what only the app knows about its chats), `Programs` (shows a file in an editor),
`AppClock` (the time, its zone and a look every few seconds), `ProjectMemory` of `@combraton/memory`, and `RunFolders`,
`DrawingRuns`, `StepRunner` and `StepMemory` of `@combraton/runner`. `layerStepMemory` is what the runner and an agent
that draws ask for what the project knows.

To build a call, write one function in the file that owns the idea and name it in its line in `makeHandlers`. A function
asks for the services it needs, and `makeHandlers` gives them to it.

## Rules

- It may import `@combraton/drawing`, `@combraton/runner` and `@combraton/memory`, and nothing from `apps/`.
- The list of calls is `calls` in `@combraton/drawing/views`. Nothing here repeats a name or a type of it.
- Every call fails only with `CallError`: one sentence, and one thing the person can do next.
- The database here is our own file. Never use the tables of the app.
- **The database is the truth.** Change it through `Store`, then call `Live.refresh`. Pages get the difference between what
  they were sent last and what is there now. A slow page gets all it missed at once, and nobody waits for it.
- **What an agent does now is only shown.** It is laid over what a page is sent (`src/doing.ts`), at most once a second for
  each run. It is never saved, and the rows, the notices and Telegram do not have it.
- **What a command prints while it works has a call of its own**, `watchCheck`, so only a page that looks at the step pays for it.
  Each page looks once a second, and the lines are made once a second for all of them. The command waits for nobody. A page gets
  the last 200 lines or 64 KB (`last-lines.ts`), as a terminal shows them. Keys are taken out before the cut, and a word that may be
  half of a key is a "…". A named value whose quote or tag is still open goes whole. This hides what looks like a key, not every secret. When the command has ended, `stepDetails` gives the same
  kind of lines as `lastLines`, with how long it ran. Beside them, `output` is still what the command printed, with every key.
- **A run keeps the drawing it started with.** An edit during a run is saved and is for the next run. The page shows the new
  drawing as the draft, and the answer says that the run goes on with the old one.
- **A call that changes something is done to its end**, also when the page goes away in the middle of it (`toItsEnd` in
  `handlers.ts`). Otherwise something could be saved and neither shown nor started.
- **Each drawing has a number** (`version`). It goes up when the drawing or an answer in it is different, whoever changed
  it, and only `Store.changeWork` moves it. An edit names the number it was made on (`basedOn`), and a run the one that the
  person looked at (`seen`). If the drawing has another by now, the call is refused. `askForChange` names no number: the
  agent always changes the newest drawing, also when it was asked from an old page.
- **What the person writes in the chat about a workflow is a question and no more.** It is told to no step, allows nothing and is
  not remembered. Its agent reads only its own work, and each answer says what it left out.
- **A question that comes twice is written once.** The page gives it an id and sends the same one again when it lost the answer.
  The server then says that it had it (`wasThere`), so the page does not wait for an answer that is there already.
  The id of the message is made from the chat and that id (`messageIdsOf`), so the chat itself knows it, also after a restart.
  In the chat of another work, or in a new one after the old one was deleted, the same id counts for nothing.
- **That agent can propose a change of the drawing, and only a person applies it** (`propose.ts`, `decide-proposal.ts`). The proposal
  goes through the same checks as every other drawing and through `hasBegun` of the runner. It is made against the drawing that the
  server showed the agent last (`shown-drawings.ts`): the agent never says which one that was. After a start of the app it has to
  read the drawing again. There is at most one open proposal for each work, and a new one takes its place.
- **A proposal is for one of four drawings** (`proposal-place.ts`, `on` in the view): that of a work that has not run (`draft`), of an
  open run (`run`), of a finished one that goes on with it (`afterEnd`), or the one for the next run (`nextRun`). The last one is
  possible only when no run of the work can go on any more (`noneGoesOn`). It starts nothing, and holds until another run begins.
- **One press does what the page showed, or nothing.** `showProposal` works out what "Apply" would do now, with every new command
  and every new text for an agent whole, and gives it a name (`seen`). When it would be something else by the press, nothing happens.
  It also says which answers of the person go away, and that a schedule pauses.
- **A part is never worse than the drawing of now.** When a step has begun meanwhile, `can` is the part that can still be done, if
  that part is a whole drawing by itself, and `cannot` says why the rest stays. A part removes nothing: no step, no way back, and no
  check, review or question (`carry-part.ts` in `drawing`).
- **What an agent wrote in a proposal is never the person's words.** The change goes into the log without words and with the name of
  the agent, and it cannot change the goal of a work. Another agent, model or effort, and an agent that may now change files, are
  marked in it (`notice`), because nobody but the person knows whether they asked for that.
- **What waits for less stands first.** A step that no longer waits for the person's answer, a check or a review, or that a loop no
  longer covers, is told before all other changes and stands in `notice` (`waits`, `loop`). One sentence names all of these steps.
- **"Take it back" is one more change.** It puts back what is still as the proposal left it, and leaves what was changed since. It
  is refused for a step that has begun, after the end of a run, where it would start the run again, and for a drawing that has run since.
- **The line of an "Apply" is never written over.** Taking it back is saved beside it (`takenBack`): when, what went back, and what
  stayed with the reason of then. `asMade` says which of its steps are still in the drawing of now as "Apply" made them.
- **A work says when its last change was made**, and by which proposal (`lastChanged`), and when somebody last edited it by hand
  (`changedByHandAt`). They are missing for what an older app saved. A page then says less, and never guesses from the sentence.
- **A stop of the app during the press is known afterwards.** What is sent is saved before (`sent_json`), and the event in the
  log closes the proposal (`closeProposal`). Without that event it is still open, and what was sent is forgotten, as after a press
  that was refused (`nothingElseWasDone`). While the log cannot be read it is `unknown`. Then it can only be discarded, if it was
  open before, and a log that is read later still says what was done.
- **Run starts once.** A second click gives the same run. With a changed drawing it is refused until the run has ended. Decisions about
  one piece of work wait for each other, and those about another one do not.
- **Only a command that passed proves something.** An agent's approval never does, not in a view and not in a receipt.
- **After a start of the app** every open run goes on. The runner sends all events of a run again, and those that were taken
  in before (`events_seen`) are only read. Nothing is saved or sent twice.
- **The saved run holds the drawing of now.** When the person changes it, or goes on after the end, `takePlan` in
  `plan-changes.ts` puts the new one there, with the event that brought it. A second path begins with that one too. `begunWith` in
  what was seen is the first drawing, for the lines in the log. The log and the receipt name each change, and the receipt
  without the person's words. When they changed it by hand, nobody can tell which of their older words still hold, so none is quoted.
- **The drawing of the work goes along with the one of its run** (`follow-run.ts`), or "Run it again" would take an older one than the
  person sees. It keeps its blanks where nobody changed a step, and gets a new number, so a page that still shows the old one
  cannot start it. When the person has drawn something else for the next run meanwhile, or a newer run is there, it stays.
  The work takes each change once, however often the log is read: `followed` in what was seen is the last one, saved in one go with it.
- **A change that is saved holds**, also when the run cannot start after it. The answer then says so, and to press Continue.
- **Every change goes one way** (`change` in `following.ts`), also of a run that looks open: it can come to its end before the
  runner has the order, and then the run goes on after that end. Before the runner hears of it, the run is marked, and the mark goes
  when its whole log is read (`going-on.ts`), also after a stop of the app. Until then nobody knows whether a saved end still holds.
  So calls about that work wait a short time for it, and are refused then. "End the run", merge, a branch and a pull request look
  only at their own run. "Run", a second path, archive, the folders and the next change look at every run of the work.
  Other work is free, and the app opens without waiting for any run (`at-start.ts`). When the log cannot be read, the run stands
  still. "Continue" reads it from the start, and "End the run" ends it here when the runner cannot (`unread-end.ts`). The runner
  then still stops the agents that it waits for.
- **A run that was ended without its log** says that nobody knows how far it came. Its work can be archived or run again. Its files
  stay in its folder, and merge, branch and removing the folder are refused until the log can be read: these calls and each start
  of the app try it, and let the runner end it too.
- **A change is refused** (`change-plan.ts`) for a run that was merged, archived, given up or has no folder any more, when there is
  a newer run, and when the other path is in the person's folder. `RunView` says the number of the drawing (`plan`) and which steps
  have begun (`begun`). Of the calls of the page only those about a proposal reach this.
- A pause that the server itself made is the `trouble` of a run: its folder could not be prepared, or the runner lost it.
  "Continue" then prepares the folder or starts the run again. After such a failure, a folder is prepared again only when the person says so.
- **A schedule starts a run as the person would** (`run-on-schedule.ts`, `start-when-due.ts`). It goes through `beginRun` with the
  drawing that the person agreed to, and gets no other rights. Nothing in it answers, allows or merges. `run.plan.dueAt` says the due time.
- **It starts only what the person agreed to** (`why-paused.ts`): that number of the drawing, its commands, the folder of the
  project, the command that gets a new folder ready and the files that are copied. Is one of them another, the schedule pauses and
  says what is different. While it is paused, by hand too, that is said anew after each change. `agreement.ts` compares with the
  last yes, also for the page of the next one (`toSchedule`).
  The goal, and what a run takes from the chat that the work began in, are kept with the schedule. New words there pause nothing
  and reach no run before a new yes.
- **One due time gives one line, and at most one run.** The line, the run and its limit are saved in one go, and the line has the
  work and the due time as its key. A run that is open skips the time. More than ten minutes late, a time is missed, and one line
  counts all that were missed in a row (`due-times.ts`), with a reason that is true of all of them (`why-missed.ts`).
- **The look every few seconds is cheap** (`resting-schedules.ts`): it reads a few plain columns. A schedule is read closely when it
  is due, when one of those columns is another one, and once a minute.
- **A run keeps what gets its folder ready** (`run.plan.setup`), as it was at the press or at the yes. `prepare` in `following.ts`
  never reads it anew. Only the person's "Try again" does (`runs.ts`).
- **No two runs of one work are open at once**, also with two servers on one database: `saveOnly` looks for another open run in the
  same transaction that saves the new one.
- **The limit counts only work** (`schedule-limit.ts`): not the time in which a run waits for the person or stands still, and at
  most one minute for each look, so sleep of the computer does not count. The run keeps it when its schedule is removed.
- Ignored files are copied into a run's folder only when the person said yes to them, by name and once per project.
- The receipt is made when a run ends, and after "End the run" in the background, because the folder may not answer. Who needs
  it before then makes it. The comparison and the list before a merge look at the folder again, and when it has
  changed since, the receipt and the card are made again too. After a merge the receipt says what was taken, for good.
- **An agent that draws looks notes up, but saves none**, also when it changes or repairs a drawing. Its note would belong to
  no run, so it could never have the person's words, and the steps would not write it again. When the person writes in that
  chat, notes are kept there as in any other one.
- The notes on a receipt follow what the person says about them, also after a merge: the dropped ones are counted and not
  shown, and one that memory does not have, or cannot give, stays as it came out of its step. "Keep" on such a note saves
  it first.
- **A note of a step is the agent's**, also when the agent says that it reports the person's words. Only a click of the
  person confirms it. Reading the event of a step again saves nothing twice, and brings no dropped note back. Its text
  is cleaned of hidden signs, put on one line and cut at 600 letters, and at most 20 notes of a step are kept.
- **The person's own words need no click.** An agent can hand in a quote with a note. `src/persons-words.ts` looks for
  it, letter by letter apart from spaces and a first capital, in what the person typed and in the answers that they
  chose. It needs 12 letters, or a shorter answer whole. When it is there, the saved note is marked with it.
- **The mark is never told. `wordsNow` in `src/words-now.ts` works out all that the person wrote for the run**, each
  time that an agent is told of it, a note is saved, or a page shows it. It is the only place that decides this, and
  any doubt means no quote: a missing one costs little, a rule that the person has taken back can cost a lot. There is
  one only when all of this is true:
  - The list of what the person typed for the work is still the one that the run began with (`wroteBefore`).
  - Nothing was said in another run of the work that this run was not told, and nothing there is newer than the last
    word of this run. So of two runs with the same answer, the later one has the words.
  - Each message of the person in any chat of the work is one that a step has told, or it came after the end of the run
    in one of its own chats.
  - The order in which it is told is the order of the times. A message has its time in the chat, because two agents side
    by side can end in another order than the person wrote to them.
  - No agent asked something in a chat, and no note to go on was left unsent.
- **A quote has the time of its last word**, not that of the note, for agents and on the memory page.
- **The list of a work** has the goal, each filled blank and each change in words, with their times (`src/written.ts`). A
  blank that is filled anew comes at its end. Another agent, model or effort leaves the list as it is, unless a word in it
  names one, its maker, a model or an effort. Every other edit by hand empties it for good, also one of the arrows, and after a change in words
  every edit does, because it can be "Go back". There is none when the work began in a chat, and for work from before the
  app kept it.
- **Drop and Change on a note with such words empty the list of its work**, so no note of that work has them any more,
  nor one that comes later. Another work in which the person typed the same keeps its own.
- **How a quote looks:** `[Later:]` stands before each later message. An answer stands as
  `[Asked: Which database? Chose: Postgres]`, or with `Wrote:` when the person typed it. What they did not type
  can hold none of these marks, and a question is never looked in. More than 1,500 letters or 2,250 bytes, or nothing
  typed but questions: no quote.
- Other work is told the words as the person's only when the run is merged, or done and not put away. Else the note is
  a hint. When such a run writes a note that is there from before, the note takes its quote, its source and its day.
- **A note of the person** keeps its lines and is cleaned of hidden signs too: its text can come from a chat.
- The files of a note are looked at in the folder of its run until that run or its other path is merged, and then in the
  person's folder.
- **Each path has its own notes.** The receipt of a second path has only what its own steps wrote. What came from the
  steps that it took over is on the first receipt. A step is not given what the other path wrote down until the person
  confirms it, because that is about other files. Only what the steps that were taken over wrote before the second path
  began comes along. When both paths write the same sentence, memory keeps it once, as a note of
  the path that wrote it first, so the steps of the other path are not given it.
- **After a merge the path that was not taken advises nobody.** Its notes that the person has not confirmed are left out
  for all later work, except those of the steps that the merged path took over. The memory page still shows all of them.
- **An agent that draws works in a copy of the project.** It is told to only read, but no lock makes it: the copy protects
  the person's files. After each answer the copy is made as it was, so what the agent changed there does not count. What it
  asks to do is refused, and a question in words ends the drawing.
- **There is normally one such copy for each piece of work.** The next drawing removes the one before, the archive removes
  the last one, and a template from words removes its own when the answer is there. The agent in it has to end first.
- **What a person asks for in the chat of a drawing is never lost.** They can write there at any time, also while the agent
  still draws. From then on nobody can tell their files from the agent's, so the copy is never made as it was and never
  removed again. The app's own messages do not count, and a deleted chat has no person in it.
- A copy also stays as long as its chat is at work or a file in it is different. Ignored files do not count.
- A copy of a drawing that had to stay, or could not be removed, is looked at again at the next drawing, at the archive and
  at the next start of the app. One of a template is not.
- **A drawing can be stopped at any time**, also while a run goes on with the older drawing. `drawnBy` says who draws.
- **An agent that draws keeps every rule, and gets its mistakes back at most twice.** After that the person sees the last
  drawing with what is wrong in it. For the person the reading rules are only hints, as for a drawing of their own.
- **A change by an agent never loses a drawing.** If the new one cannot run, the old one stays, and `lastChange` says why.
- **A drawing that a stop of the app cut off is not started again by itself.** It says so, and the person asks again.
- **Files of a project are read only with `readProjectFile`**: ordinary files inside the project, and at most 200 kB. What
  comes from them is given to an agent in quotes, cut, and with the sentence that it is no order.
- **Nothing in a shared template is trusted.** It goes through the checker each time it is read, and a broken one is listed
  with its problem. Of more than 200 files the first 200 are read, and the list says so.
- **Saving a shared template writes one file and never commits.** A new one never takes the place of a file that is there,
  also not of one whose name differs only in capital letters. This needs a disk with hard links. On another one, saving
  fails with a sentence.

## What is proved

- **Green means: this command passed on exactly the files that are there now.** The runner names the files before and after each
  command, before the next step can start. `standing.ts` compares these names with the files of now. Until somebody looks at
  the folder, the last name and what the agents said they changed count.
- **A name that is not known proves nothing.** That is so when nobody could look, and in runs from before the names.
- **A card and its receipt say the same.** A run without a kept receipt gets its card anew at each start, because an older
  version may have made it by other rules. A run that was merged keeps what it said.
- A command that changed a file that was there is not green, because nobody ran it on its own result. One that only added files
  stays green, and so do those before it, or two commands that each write a report could never both be green. The list
  names new files, also those of a command that failed, and says which green command ran before they were there.
- Files that git ignores do not count, as `.env` or a folder with a build. No name says that one changed, and a merge does not
  bring it either.
- **One list of what is not proved**, made by `notProved` for the receipt, the comparison and the merge alike. It also names steps
  that were stopped, failed or never ran.
- **What an agent did not check stands first in that list**, in its own words. The line of a review that approved is made by
  `approvedLine` alone, and every place shows that line: not everything was checked, then no command checked it, then its
  result. A review from before agents were asked keeps the words it had. Nothing is guessed from its result.
- **How long an agent worked never goes down.** `noteWorked` adds up `worked` of a step from the events, over all its rounds
  and tries. While a step waits for the person, or was stopped, its time stands still. When the app was closed while agents worked,
  the runner says from when until when (`appClosed`), and none of them counts in between. `atLeast` says so from then on. Only
  in runs from before that field the longest silence before a lost agent is taken for it. A run that ended before the app did
  this has only the times of the last round. In all these cases the page says "At least".
- **No view of a run holds a key** (`keys-in-view.ts`). `viewWithoutKeys` hides them where a run becomes a view, so the cards,
  the lists, the messages and the receipt never have one. The saved events and what the next agent gets stay as they are. So
  do the command of a permission question and the commands of a drawing, because the person must see what runs.
  The sentences of a schedule have none either (`scheduleWithoutKeys`), and what is different since the last yes is told from
  drawings without keys (`drawingToTell`), because a sentence can cut a key in two. Only the commands to say yes to are whole.
- **The result of a run is for the page alone** (`run-result.ts`): the whole last answer of the agent that `resultOf` picks (the last one along the arrows), the
  files outside that agents told of, and what is open. It is worked out from the saved events with each call, so old runs have one
  too. A branch, a pull request and Telegram are written from the receipt and the view of a run, and neither holds that answer.
  Told paths are taken out of results and open points there, and out of the text of a pause: `pathsHidden` leaves only the name of
  the file. They are not taken out of a question or a permission, because nobody can answer without them. It searches for words
  and uses no pattern, because a view is made anew at each event. What leaves the app goes through `withoutLocalPaths` of
  `combraton/drawing` too, which also finds paths that nobody told.
- **When two agents ended beside each other, the last one is the same on both paths**: a step that was taken over has the time of its
  end there in `endedOnFirstPath`. Its `endedAt` stays empty, because nothing of it happened on this path.
- **A told path is data from an agent** (`told-files.ts`). Only a whole path or one from `~/` is looked at, on one line and never on
  another computer. A link is not followed, and nothing reads what is in a file. A disk that does not answer holds a thread of
  the server for as long as it likes, so there are never more than two looks at once, for all calls together. Only the first 50
  files are looked at. The end of a step keeps 100 of them and says how many more there were.
- **What a merge would do to the person's own files stands in that list too** (`merge-risks.ts`): lines that they had not
  committed and that go away, and that their folder has moved on. It is asked anew each time until the merge, and then kept.
  When nobody can tell within five seconds, the list says so.
- A check that a second path took over is `reused` and never `proved`: it did not run on these files.

## The files of a run

`runFiles` gives the names of the files that a run changed until now, and `runFileLines` the lines of one of them, of the whole
run or of one step. Both work while the agents do, and nothing of it is saved.

- **A look at the folder is shared** (`run-looks.ts`): there is never more than one at a time for a run. After each one git rests
  three seconds, or as long as the look took when that was longer. A page that asks in the meantime gets the last look, or waits when
  something happened since. With many thousand new files on a busy computer that can be most of a minute. The times of the files are
  read once for each look (`written-at.ts`).
- **While a call reads the files of a look, the next one waits**, because it takes the files of the last one away. So a call asks for
  one look only: a second one in the same scope would wait for itself.
- `filesNews` in the view of a run is a number that grows when an agent has done something that can change a file
  (`file-news.ts`), so a page asks again only then. A step that waits for the person does nothing (`isAtWork` in `doing.ts`).
- **A step stands beside a file only when the saved points of the run say so** (`file-works.ts`). A step that only reads, and a
  review, never do. A run from before these points says "step not known". When the folder is removed, the answer comes
  from `kept_changes`.
- **A file that was moved keeps its steps** (`file-history.ts`). It is followed back through the steps, by the older name from each
  move on, and the lines of a step come with the name that the file had then.
- **`runFilePicture` gives one side of a changed picture** (`run-file-picture.ts`), before or now, for the whole run or a step. It
  comes out of git and never from the path that the page sent: a name that is not among the changed files gets no picture, and
  neither does a link. The first bytes say what it is (PNG, JPEG, GIF, WebP), not its name. Above 5 MB or 40 million points, and
  for a file in Git LFS, the answer is the reason. Nobody keeps the pictures of a removed folder. A step that moved a picture has
  nothing "now" under the old name, and `movedFrom` beside the one before.
- **`openInProgram` shows a file and never starts one** (`open-in-program.ts`). `inside-folder.ts` follows every link first and
  then asks whether the place lies in the folder of the run or of the project. A file outside counts only when the result of the run
  names it, and not when it or a folder on the way to it is a link. So a file in a cloud folder that is a link in the home folder
  is refused too. An agent can still swap a file in the moment between that look and the program. The names of a normal chat
  count from the top of the git repository, so for a project the server asks git for that (`topOf`) and starts there. When git
  does not know it, nothing opens.

## The runs of a piece of work

- `listRuns` gives them all, and `showRun` one of them with its other path, as `WorkView` has the newest. A run is never changed
  into another one: "Run it again", and a start from a step, each make a new run with a folder of its own.
- **`startRun` is only the first run.** Each later one is `runAgain` or `startFromStep`, so that no agent can start it and no late
  second click either. All of them go through `start-run.ts`, one after the other for each piece of work.
- **Before another run, the page can ask what it would be** (`toRunAgain`, `startPlaces`): the goal, the number of the drawing,
  whether the changes of the last run are in the project, which files outside it are still there, how the drawing differs from the one
  of that run, and which later words a step hears again. The start sends the `number` of that run back. If it is another by now, nothing starts.
  `runAgain` does the same with the goal: that of a chat can become another one while the number of the drawing stays.
- **A start from a step is a new run, not a second path** (`start-from-step.ts`). It takes the place in the log, the results and the
  saved files the way a second path does (`branch-point.ts`), and names the older run in `begunFrom`. It runs the drawing of now, so it is
  refused when a step that it would keep is another one there. Without files saved at that place it is refused too, and says why.
- **A step that was taken over counts for less**: no command of it is proof for this run, and it cannot be done again there, only
  in the run that did it.
- **Runs that share steps are one family** (`family.ts`). Only one of them can go into the person's folder, or that would hold a
  mix of two runs that nothing was checked on. The refusal names "Keep as a branch" when that is possible now. What one of them took over knows the notes and the words of the run that did it, up to that place.
- `copyWork` makes a new draft from the drawing of the work with its blanks and answers, never from the filled one of a run. Its
  commands are read by the person anew.
- **Until its first run, the person can give a copy another goal** (`changeCopyGoal`). It is written where the old one stood, and the
  drawing gets the next number with it. So a Run of a window with the old goal is refused, the agent in the chat reads anew, an open
  proposal is read anew before it is applied, and a schedule pauses. "You changed the goal." is then the last change, with its time.

## Two paths

- **"Branch from here" and "Redo this step" are one function**, `branchFrom`. The first keeps the step, the second runs it again.
  Everything after it runs again, and so does every step that ended later. `branch-point.ts` finds the place.
- **The second path begins with the files that were saved when the next step started**, so the first path may still be at work, and
  what happened in its folder since does not matter. When nothing has started since, the files are saved now.
- **A second path knows what the person said in the first one until the place where it left it.** The note at its start is the
  newest. All its agents are told. A redo also knows all that they said to this same step, in its rounds and after them, so that
  nothing they asked of it gets lost. What they said later to other steps, or answered later, stays in the first path.
- **What the person changes of what a step was given goes only with a redo** (`given.ts`): its text, the goal, what a step before
  it handed on, and notes from memory, which can only be left out. It is kept once, as `given` in the plan of the second path, next
  to the note. Only that step is told it, in each of its rounds. The drawing, the goal of the work and the memory stay as they are.
  Each part has to be one that the step was given in its last round. When more than its own text changed, it starts in a new chat,
  because the one before it still holds what was there.
  An agent easily notes another goal or another text as a decision of the person. So what such a step notes as decided or rejected
  is told to no agent before the person's yes (`unsureSteps` in `other-paths.ts`).
- `stepDetails` gives what a step was told part by part, worked out from the events before its round, as the runner does it. A part
  that was left out is there too, marked.
- When the person changed or removed the goal, the text of the step or an answer of theirs, or wrote a hand-off anew, no note of
  the work counts as their own words (`words-now.ts`): nobody can tell which words that took back. A hand-off of an agent or a
  check, or a note from memory, that is only left out takes none back.
- Branching never changes the first path. Its events, its folder and its receipt are only read.
- **A chat is copied only for the same agent**: for the steps right after the one it branched from, and for a step that a loop goes
  back to. A review always starts a new chat. Everybody else gets the results from before as text. The card says so when a
  chat could not be copied. A chat whose place at the end of the step is not known is not copied, because it may hold more.
- Nothing goes on from a question whose answer ended the run. It can only be asked again.
- There are at most two paths in a run, and only one of them can be merged. So after a merge no second path begins.
- **A chat as the first step** (`from-chat.ts`): it counts as done, the run starts with the files as they are now, and an agent
  that goes on there works in a copy. The chat itself is never written into.
- **The goal of a drawing of a chat is what the person wrote there** (`chat-goal.ts`), when they typed none. A long chat keeps
  its first message and as many of the last ones as fit. What is left out, and files that came with a message, are named.
  Keys and passwords are hidden, and nothing else. Every new run reads the chat anew, before it takes the answer of the
  chat, so that the two fit. A second path keeps the goal of its run, because the two must be comparable.
- **Work that begins in a chat with a template, or that an agent draws, gets a card for the chat in front.** Every step of the
  template or of the agent runs. The card never runs: when the chat is gone or has no answer yet, the card says so, and the
  next agents are told nothing. The person can rename it, move it or take it out, and then it stays out. A template has
  no such card, also when somebody wrote one into a shared file. The card itself is in `src/chat-card.ts` of the package `drawing`.

## Merging

- **A merge changes nothing in the person's folder that the list before it did not show.** `toMerge` reads the folder of now, never
  the kept receipt, and gives one name for the files and the list of what is not proved. `merge` makes both again and answers
  `notSeen` when the name is another one.
- It is all or nothing. When the person changed one of the files too, nothing is touched and the files are named.
- A run that is at work or waits for an answer is refused. What a paused one did so far can be merged, and that ends it:
  nothing goes on behind what the person took. An agent of an ended run that missed its stop is stopped first, and as long as
  one works in a chat of this path, the merge is refused too.
- A second click gives the answer of the first one.
- **The run says that a merge begins before the first file goes over.** When the app is ended in between, nobody knows what
  became of it. Then the other path, a new path and "Continue" are refused, until the person presses Merge on this path once
  more. The folder of the run remembers a merge that went through, so this click says so, writes nothing and leaves alone what
  the person did with these files since.
- **That mark goes only when the folder of the run says that nothing went over**: after an error, a clash or `notSeen`, and when
  the list for this path is opened. Otherwise both paths could end up in the person's folder.

## A branch, and a pull request

`keepBranch` makes a git branch with the changes of a run in the person's repository. `openPullRequest` sends that branch
to the remote and opens a pull request. The app does both (`RunBranches`), because both need its git and its accounts.

- **Only a click of the person starts them.** They are calls of the page and of nothing else: no tool of an agent, no step, no
  message in Telegram. `apps/server/src/combraton/onlyAPersonCode.test.ts` fails when other code names them. Keep it so.
  What else only a person may call, and what a program on the same computer can still do, is in `combraton/docs/decisions.md`.
- **Each has a call before it that says what would happen** (`toBranch`, `toPullRequest`), with a name for exactly that, `seen`. The
  second call looks again, and answers `notSeen` when anything is another one: a file, the last commit, the remote, the
  account, a commit that goes along, a warning.
- A branch that is there is never written over. The same changes on the same commit are the same branch, whatever it is
  called, so a second click finds it. Nothing about it is stored.
- **Lines of the person that they had not committed stay out**, where git can take them apart from those of the run. Where it cannot, the
  file is named, and a pull request also needs `uncommittedToo`. When a part of the run fits nowhere, nothing is made.
- **What git remembers of a remote proves nothing.** `commits` holds what no address of the push has, asked there and then, and
  `unsure` what only the memory vouches for, when nobody could look.
- When the answer of the remote is lost, nobody sends twice: the next look finds the pull request that is there.

## Old folders

**Nothing removes the folder of a run by itself**, not a merge, not the end of a run and not the archive. Only the person
does, in Settings, Maintenance. The folders are `combraton-runs/<runId>/` in the app's folder for worktrees, and the column
`folder` of the table `runs` names each one.

- The list has work whose runs have all ended, and never one in the middle of a merge. For each folder it says what
  removing it would do: `holds` is `merged` only when its files are still those that were merged, and `unknown` when its
  repository can hold work that no file shows, such as a stash or a branch that an agent left again, and
  a change in a submodule is in no merge.
- The click brings back the name of the files that the list showed. When they are others by now, an agent works there, or
  another run started from inside the folder, nothing is removed.
- What the run changed is kept first, in the table `kept_changes`, and `folder_removed` is set to `begun`. So the comparison, the
  receipt and the steps say the same as before, and after a crash nobody merges or goes on from half a folder. A folder
  that could not even be moved away is whole, and the mark is taken back, after a crash at the next start.
- `folderNow` and `changesOf` know about this. Ask them, not the column `folder`.

## What it does not do

- An agent that is started in the moment in which the app breaks down cannot be stopped after the next start. Neither can
  one that writes a template from words. Their copies of the project stay on the disk.
- **When the server is killed hard or crashes, a watcher stops the agents**: politely, and five seconds later for good. It is a small
  shell beside each Claude Code, Codex and Gemini (`agentWatcher.ts` in the app). On Linux the
  helper that starts the programs of the server already stops the agents at once, without the polite time. There the watcher is the
  second guard, for when the helper did not start or was killed too. On Windows there is no watcher, and nobody has proved that
  every agent ends there. An agent that does not listen to the polite stop can still write for those five seconds, also when the
  app is back sooner and has begun the step anew. The watcher does not stop a command that an agent has started in a process
  group of its own. That can go on unseen, beside the agent that begins the step anew after the next start.
- `describeTemplate` draws a template from words only. It cannot change one that is there.
- It does not find out whether a drawing has everything the goal asks for. A goal that ends with "then I decide" can get a
  drawing without a question.

## Where things are

- `src/handlers.ts`: one line for every call. `src/combraton-server.ts`: the service and its layer.
- `src/works.ts`, `src/runs.ts`, `src/project-setup.ts`, `src/step-details.ts`, `src/receipt.ts`, `src/branch.ts`, `src/compare.ts`,
  `src/merge.ts`: the calls. `src/branch-places.ts`: from which steps a new path can start, and what each would keep.
  `src/keep-branch.ts` and `src/pull-request.ts`: the calls about a git branch, over `RunBranches` in `src/run-branches.ts`. `went-wrong.ts` has the sentences of the comparison, `from-first-path.ts` what a second path is told of the steps it keeps.
- `src/run-list.ts`: all runs of a piece of work. `src/copy-work.ts`: a copy with a new goal. `src/start-run.ts`: the first
  run and each later one, `src/to-run-again.ts`: what the next one would be. `src/start-from-step.ts` with
  `src/start-places.ts`: a new run from a step of an older one, and what it would take over. `src/family.ts`: which runs share steps.
  `src/done-by.ts`: which agent, model and effort did a step, when the drawing names another now.
  `src/new-run.ts`: what every new run needs. `src/follow-run.ts`: the drawing of a work goes along with the one of its run.
- `src/old-folders.ts`: the list of folders that old runs left, with `src/folder-size.ts`. `src/remove-folder.ts`: removes one.
- `src/look.ts`: a run and its files as they are at this moment, or as they were kept. `src/chats.ts`: what the app has to tell about a chat.
- `src/draw.ts`: which agents draw right now, and what becomes of their drawings. `src/ask-to-draw.ts` is the talk with
  one agent, `src/drawing-prompt.ts` what it is told, `src/project-facts.ts` the part about the project, and
  `src/drawing-copy.ts` the copy it works in. `src/drawn.ts` is what a drawing changes in its work, and
  `src/drawing-end.ts` ends its agent and removes copies. `src/ask-for-change.ts`: a change in words, and stopping.
- `src/put-old-away.ts`: a draft whose goal was changed goes to the archive once the drawing for the new goal is there.
  It stays, and the new work says why, if it ran, is being changed, or is not the version the person looked at.
- `src/templates.ts`: the calls about templates. With `seen`, one that somebody else changed meanwhile is not saved over. `src/shared-templates.ts`: those that are files of the project.
- `src/project-file.ts`: how a file of a project is read.
- `src/rules.ts`: the project's own rules for every drawing.
- `src/following.ts`: gets a run's folder ready, starts the run and follows it. `src/take-in.ts`: what one event does to the saved run.
- `src/change-plan.ts`: another drawing for a run, also after its end. `src/plan-changes.ts`: what such a change does to what is shown.
- `src/files-while-asking.ts`: counts the files that a step changed when its agent asks the person. A step that ended has
  the number from its end.
- `src/view.ts`: a drawing and its events in, what the page shows out. `progress.ts` and `happen.ts` go through the events, `happen-asks.ts` those that ask the person,
  `taken-over.ts` puts in what came from the first path, `proof.ts` and `standing.ts` say what a command has proved, `not-proved.ts` has the list, `permissions-view.ts` says what was asked and allowed and names the folders in short, `words.ts` has the sentences, `work-view.ts` puts runs into a work and a row.
- `src/memory.ts`: the calls of the memory page. `src/step-notes.ts`: the notes that steps write down, on their way into the
  memory and onto a receipt. `src/step-memory.ts`: what a step is given. `src/other-paths.ts`: whose notes are
  left out of that, and from which runs the person's words count. `src/words-now.ts`, `src/written.ts` and
  `src/persons-words.ts`: what the person wrote for a run, before it and since, and whether an agent points at it. `src/chat-steps.ts`: which step is done in a chat, for the two memory tools of its agent.
- `src/ask-workflow.ts`: the person asks about a whole work, in one chat of its own. `src/workflow-prompt.ts` is its first message,
  `src/workflow-copies.ts` the copy of the project that its agent reads, with the time when it was made, and `src/workflow-chats.ts`
  what the app has to do for it. Gemini does not answer there yet. A chat that began while the drawing was made is told once, with
  the next question, that the drawing is there (`lacksDrawing`).
  `src/workflow-reading.ts` is all that this agent can look at, with the words in `src/workflow-texts.ts` and `src/schedule-text.ts`. `src/workflow-file.ts` is
  its one way to a file of that copy, for an agent without a tool of its own. `src/others-words.ts` takes keys
  out of what others wrote, marks it as theirs and cuts it into parts.
- `src/propose.ts`: the agent in that chat proposes a change. `src/proposal-input.ts` makes a whole drawing of what it wrote, and
  `src/shown-drawings.ts` knows which drawing it read. `src/show-proposal.ts` and `src/proposal-list.ts`: what the page and that agent see.
  `src/proposal-press.ts` is what a press would do now, from `src/proposal-place.ts` (where it goes), `src/proposal-words.ts` (what
  to read before it) and `src/proposal-answers.ts` (what it does to answers and to a schedule). `src/decide-proposal.ts`: apply, take back, dismiss. `src/store-proposals.ts` is the table.
- `src/project-contents.ts`: whether a project holds work, notes, drawing rules or an answer to "Before a run". An agent may delete only one
  without any.
- `src/project-work.ts`: what the page of a project shows of all its work: small drawings, results and which notes went on.
- `src/live.ts` and `src/updates.ts`: what pages are shown, and the small updates. `src/doing.ts`: what the agents of open steps do now.
- `src/watch-check.ts`: what the command of a check prints now. `src/ended-command.ts`: how it ended. `src/last-lines.ts`: the end of an output, for a page.
- `src/store.ts`, `src/records.ts`, `src/migration.ts`: the tables and what is in them.
- `src/run-past.ts`: reads the events of a run again, for its details and its receipt.
- `src/run-result.ts`: what came out of a run. `src/told-files.ts` looks at the files outside its folder, and `src/told-paths.ts` takes
  their paths out of the lines that others may read.
- `src/run-files.ts` and `src/run-file-lines.ts`: the two calls for the files of a run. `src/run-changes.ts` is what both start from,
  `src/file-history.ts` which steps changed a file, and `src/step-files.ts` the files of one step for its details.
- `src/open-in-program.ts`: shows a file or a folder in a program. `src/programs.ts` is what the app gives for it.
- `src/errors.ts`: errors that several calls share.

## How to test it

```sh
pnpm exec vp test run combraton/server
```

The tests use a real database file, and the made up runner and folders of `@combraton/runner/testing`. `test/testkit.ts`
opens and closes the whole server like a start and stop of the app. `test/two-readers.test.ts` gives the same made up runs
to the runner and to `happen.ts`: how often a loop went back, what was let through and who sent the work back must be the
same in both. `apps/server/src/combraton/projectWork.test.ts` goes
through the app's real socket, and `drawingPaths*.test.ts` beside it use real folders, commands and database files.
