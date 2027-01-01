# Design of Combraton V1

All six stages of the [build order](#build-order) are built. There is no release yet. Real agents were tried
with Claude Code, Codex and MiniMax. Gemini and Telegram were tested only against made up services. Words are
explained in the [glossary](glossary.md), and the [guide](guide.md) says how to use the app.

## What we are making, and why

Coding agents are good at one task. Larger work goes wrong for three reasons:

- People are not involved at the right moments.
- Afterwards nobody can say what changed and why.
- Agents forget, or remember things that are no longer true.

Combraton V1 is an app for one developer on their own computer. It opens as the normal agent chat people
already know. One click turns the same work into a drawing: steps, checks, loops and stops. The person sees
what each agent did, answers questions, goes back to any finished step, tries a second way beside the
first, and gets a short honest receipt at the end.

V1 is known for one thing: go back to a finished step, try another way, and compare both.

**The drawing exists so a person can see the work, understand it and review it easily.** It is not
decoration and not an editor for experts. When a feature makes the drawing harder to read, the feature
loses.

V1 works when a developer who has never seen it can, without help, start it with one command and chat,
turn a goal into a drawing and run it with Claude Code and Codex, try another way from a finished step and
compare, and say from the receipt what changed, why, and what was not proved.

It has failed, even if it runs, when it feels like two products glued together, when a green mark appears
on something no command checked, or when a person must learn new words before doing anything useful.

**Not in V1:** drawing by hand what then becomes a workflow, a browser debugger, a hosted web version,
teams, phones, a signed Mac app, more than one extra path per run, and connecting two existing programs:
PIO, which runs agents, and CBR, which keeps memory.

## How it fits together

```
 web page (T3's chat and our drawing)
        |
 T3 server ---- our module "combraton"
                   |            |             |
                drawing       runner        memory
                (rules)     (T3 in V1,    (CBR v1 in V1,
                             PIO later)    CBR engine later)
```

Three names: **Combraton** is the app and its control, **PIO** runs agents, **CBR** is memory. V1 builds the
places where PIO and CBR fit. They move in step by step later.

Our code is in one top folder. Everything outside it is T3 Code, except two small folders inside T3's
server and web app that only join the two sides. Our packages never import from T3's apps. They say what
they need, and the joining code provides it.

| Folder                       | What it holds                                                       | Today  |
| ---------------------------- | ------------------------------------------------------------------- | ------ |
| `combraton/drawing/`         | What a drawing is, its rules, templates, the text of a receipt      | Exists |
| `combraton/runner/`          | The runner's calls, and the version that uses T3                    | Exists |
| `combraton/memory/`          | CBR v1: save, ask, check, show                                      | Exists |
| `combraton/server/`          | Joins the three to T3's server                                      | Exists |
| `combraton/web/`             | The drawing screen, side panel, compare, receipt, memory, templates | Exists |
| `combraton/telegram/`        | Questions and answers through your own Telegram bot                 | Exists |
| `combraton/upstream/`        | The rules of our name, used when we update from T3                  | Exists |
| `combraton/brand/`           | Our name and mark                                                   | Exists |
| `combraton/scripts/`         | Checks and the T3 update script                                     | Exists |
| `combraton/docs/`            | This design, decisions, glossary, guide, `SEAMS.md`                 | Exists |
| `apps/server/src/combraton/` | Gives our code T3's chats, folders and saved points                 | Exists |
| `apps/web/src/combraton/`    | Gives our screens T3's chat view and message box                    | Exists |

Our own data (drawings, branches, memory) has its own SQLite file, `combraton.sqlite`, with our own database
changes. The engine that keeps runs going has a second file, `combraton-runs.sqlite`. We never add to T3's
numbered changes, because the next T3 release would use the same numbers. [SEAMS.md](SEAMS.md) lists every T3
file we changed, and a check fails when one is missing. That is what keeps updates from T3 possible.

## Where a new kind of step goes

A drawing has four kinds of step: an agent, a check (a command), a question to the person, and a review by
a second agent. The agents are Claude Code, Codex, Gemini and MiniMax. A new kind of step touches these
places:

1. `combraton/drawing/`: the written format and the checker's rules for it.
2. `combraton/runner/`: how it runs and how it ends.
3. `combraton/web/`: its card and its panel.
4. The [glossary](glossary.md) and this page, when it brings a new word.

## The runner

The runner is a fixed set of calls, so that the part behind it can be replaced.

| Call             | Meaning                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| `startStep`      | Give an agent its brief, folder, model and permissions. Asking twice with the same key starts it once |
| `waitForStep`    | Return how it ended and why, what it said and its structured notes                                    |
| `stopStep`       | Stop it                                                                                               |
| `requests`       | What the agent asks for while it works: a permission, or a question in its chat                       |
| `answerRequest`  | Allow or refuse a permission. "Allow for this run" is the app's own, and an agent hears only a yes    |
| `answerQuestion` | Answer the one question of an agent that has ready answers. It hears it as if it was said in its chat |
| `savePoint`      | The place that the conversation of a chat has reached. A later round in it does not move this place   |
| `branchFrom`     | Copy the conversation of a chat once per key, to go on in another folder. No file changes             |

V1 does this with T3's threads. PIO replaces it one agent type at a time, only when it does something T3
cannot, and the same tests pass for both.

T3 has what most of this needs, with gaps. A saved point of T3 holds files that were never committed, but not
ignored files. So:

- T3's workflow engine keeps a run going, also over a restart of the app. It has a database of its own. What a
  run does next is decided in our runner.
- A change of our runner that old runs cannot follow needs a new version number, and the old version stays
  until they end. A drawing is data, so editing one is not affected.
- A new path makes a folder from the saved point, and then copies the chat into it.
- If an agent crashes, it is started once more by itself. Our runner first puts back the files from before the
  step, so it does not work on half finished edits.
- T3 has no "read only" mode for agents.

## Memory

| Call    | Meaning                                                                                    |
| ------- | ------------------------------------------------------------------------------------------ |
| `save`  | Keep a decision, a finding or a rejected idea, with its source and the files it depends on |
| `ask`   | Return what matters for a goal and a set of files                                          |
| `check` | Say which items may be out of date because a file they name changed                        |
| `show`  | Show exactly what one step was given                                                       |

Beside these, the person can confirm, change or drop an item, and turn memory off for a project. Memory also keeps
who was given an item, who looked it up and who acted on it.

V1 ships a small memory of its own, CBR v1: a TypeScript module on SQLite.

- Every item has a source and, where possible, the files it depends on with a fingerprint of their content,
  including files not committed yet.
- Only the person can make a decision binding. Agents only suggest.
- Rejected ideas stay visible, so agents do not try them again.
- What a step was given is saved word for word and can be shown later.
- When something was not searched, it says so.
- No model runs inside memory. Search is by words and files.

Claude and Codex keep their own private memories, and those stay on. Neither can see the other's. CBR is
the shared one, and it reaches every agent in two ways: the app puts what matters into the brief, and two
small tools, `memory_ask` and `memory_note`, let an agent look something up or note it. In a brief, what the person
confirmed stands like the person's own words. What only agents said stands between marks, as information with its
author, so that no agent can give another one an order. A note can quote the person. When the app finds that quote in
what the person typed, later agents are told those words as the person's, without a click.

Agents hand in short notes at the end of a step. The person keeps or drops them on the receipt. Another agent
may use a note at once, marked "not confirmed" until the person confirms it. In a chat of a project, any
answer has "Save to memory". Each project has a memory page. A path is not given the notes of the other path,
also when its agents search memory. After a merge, the notes of the path that was not taken are given to no
agent until the person confirms them.

## The drawing

### Easy to understand

**The ten second test.** A person who has never seen this work looks at the drawing for ten seconds, clicks
nothing, and can answer: What is this trying to do? Who does what? Where does it stop for me? What proves
it works? What is happening now, or what went wrong?

1. The story comes first: a line above the drawing tells the whole workflow, and **Read the goal** shows all
   of it with the goal.
2. It reads from top to bottom. At most three steps side by side. Up to eight steps fit on a 1440 by 900
   screen without moving the drawing.
3. A card shows who, a short name, one line in words and, once there is something to say, its state in a
   word. In a draft the last line names the model and the effort instead, which are what a person can still
   choose. In a run, time, cost, model and files appear after a click.
4. The line on a finished card is its result, such as "Found 3 places that send messages". It does not only
   say "Finished".
5. One thing stands out: first what needs you, then what failed, then what is working. The rest is quiet.
6. Arrows say what is handed on, in one to five plain words. A loop says it in words: "Goes back if the
   review finds problems. Round 2 of 3".
7. No ids, no jargon, and never colour alone. Every colour also has a word.
8. Nothing lies on a card. A drawing that is larger than its place stays readable, and a line says which steps are
   in sight, who is at work, and how many are above and below. In a run it stands in the place of the story, so that
   it takes no more of the drawing. The small picture of the whole stands only where the drawing leaves room for it, and
   the zoom buttons go into the line when the drawing is too wide to stand beside them.

### One piece of work, two views

A chat is a drawing with one step. The header has `Chat | Drawing`. It is the same line above both, so
nothing moves when the person switches, and it leads to "Needs you", Memory and Templates from both. Above those
two pages, and above a template that is changed, stands the same line, with an arrow that goes back. In the
sidebar a workflow is one row, with its agents' chats folded under it. A step's chat offers no Workflow, and its box says who gets the
message: "Steer Codex" only while a message goes into the running work, else "Write to Codex". Choosing Workflow inside a chat makes that chat step one of the drawing: a
card of its own that is done already, in front of every step of the template or of the agent that draws. A
step's panel looks like the chat, not like a terminal. A chat at rest can also grow by itself: the first step
that is added to it makes a drawing whose first card is the chat, and the chat is never changed. With Workflow chosen, the message box shows none of the
controls of a normal chat. The person can choose the model of the agent that draws. The chat of a draft says that
nothing has run yet, and leads to the drawing. The receipt and the comparison stand behind the drawing: the line
says "project / work / Receipt" there, without the switch, and the name of the work leads back. At the right it
has only "Needs you", "Memory" and "Templates".

A panel stands beside the drawing, and it has two levels. While no card is chosen it shows the whole workflow: its
name, where it is, and its tabs. A card opens its step as a sheet on that, and "Back to the whole workflow" or Escape
leads back, with the keyboard on the card. A tab stands there only when it has something true to show. "Plan" is always
there: the goal, the name, every command that will run on this computer, the rules, and who changed the drawing and
when. The person can hide the panel, and this browser remembers it. "Chat" at the top leads to the same tabs
as a page, at its chat. That chat is the first tab, but a draft that cannot run opens on its Plan. A normal chat has no
level of a whole workflow.

The panel of a step in a draft begins with who does it: agent, model and effort in one row, and then what it is told.
Everything else is one line each that says what is set, and opens its fields with a press. A line opens by itself
only when what is in it must be mended. What is seldom done, a new name, another place or taking the step out, is in
a small menu in the head. A step is added where it will stand: with the plus on the arrow below the open card, and
only there, so that a drawing at rest is quiet. The small menu can do it too, for the keyboard and for where the panel lies
over the drawing. Neither the plus nor the words beside it ever lie on a card.

The panel of a check shows its command once. In its field it counts as read for Run by the same rule as everywhere,
once it is saved. Where the field hides a part of it or breaks a line, or the person's answers change it, the whole
command that will run stands below, and only that counts. A browser breaks a line in a field after a hyphen too, and
then it reads as another command. With several checks a row in the head leads from command to command.

What keeps a step from running stands in its panel, over the fields, with the one press that mends it. "Fix it" is the
app: at once, always the same and free. "Write it for me" is an agent, and it writes only words that are missing. It
never changes who does the step, what it may do or its place, nor any other step. The server checks at the press
that something is missing there, and nothing runs until the agent is done. The rest of the drawing stays open
to the person, and what they type is never replaced. That is decided field by field: only a field that both wrote is
asked about, with its name and the words of the agent. A window that is behind stops and decides nothing.

Steps are counted in one order everywhere: row by row, from left to right (`stepOrder`). A card on the free ground
counts in the row that it would have.

What no single step can mend has "Propose a mending", in the step and in the Plan. It asks an agent in the workflow's
chat, and the button says which one. What comes back stands at the top of the Plan, whole: what to look at first, what
changes, each command and each task with what stood there before. "Apply" sends back the name of exactly that, so the
server does nothing when it is another change by now. The page that shows it is `mending/proposal-box.tsx`.

On a page of less than 960 px the panel lies over the drawing, which is dimmed behind it. It never comes there by itself,
and it stays when the window gets smaller while somebody writes in it. A line below the panel keeps Stop and the way to
what waits in reach while a run goes on, and Run for a draft. Run starts nothing before every command stood in clear
sight for a second, so a double click cannot start what nobody read: the first press opens it in the "Plan". The page behind "Chat" has the line of a run too. When two
paths go on and one is on the screen, a button says what the other one does, and leads to it.

When less than 700 px would be left for the drawing beside a panel, the sidebar folds, and it comes back when the
panel goes. What the person does with the sidebar meanwhile stays.

When the page loses its connection it says since when. What it shows is from then, so nothing counts on, nothing
beats, and what cannot be sent now is grey.

### A project, and all of them

The next larger thing around a drawing is its project. Its page shows earlier work as small cards and, below them,
large, what waits, works, is paused or was not run yet. Every card has a very small picture of its drawing, from the same places as
the drawing itself. The name of the project in every top line leads there, and so does one more press of "-" on
a drawing at its smallest. The wheel and a key that is held down never leave a drawing. The page of all projects
is a table: what needs the person, the latest work, how many agents work, and when something happened last.

What stands there is known and not guessed. "Gave it a finding" stands between two cards only when a step of the
later work was really given that note. Nobody wrote a sentence about a project, so its folder stands there. What
changes all the time comes from the rows of the sidebar, and the rest from one call, which is asked again only
when a row of the project changed. A computer that could not be asked is named, so the page never says that there
is no project, or that nothing waits, while nobody knows.

### Keys

All our keys stand in one table, `combraton/drawing/src/keys.ts`. The app's shortcuts take them from there, so the
person can change them in the settings, and the window "Keyboard" (the key ? or the button at the end of the
top line) shows them as they are now, in one list. They work as soon as the page is on the screen. A key never
works while something is typed or while a menu or a window is open. Above a chat, and in the chat of a step beside
the drawing, the letters belong to the message box. When the field of a word goes away while somebody types, the
rest of the word is no key: a letter acts again after a second, a click or Tab. A sign counts only as itself, on
every keyboard. A key of ours and one of the app never hold at the same time, so an old file of keys changes
nothing. Delete removes only the card that has the keyboard.

The search window shows chats, workflows and templates in this order, three of each before a word is typed, and
then the actions of the app. Where a thing is, or "Use it", stands at the right end of its line.

### An agent draws it, a checker checks it

There is one written format for a workflow, `combraton.workflow/1`. Agents, templates and edits by hand all
produce it, and the same checker runs on all of them.

1. The person types a goal. An agent gets the goal, the format, the project's own rules for drawing and
   what memory knows. It returns a workflow.
2. The checker, which is plain code, runs its rules. If one fails, the exact problems go back to the agent,
   at most twice. If it still fails, the person sees the drawing with the wrong step marked.
3. The person reads and edits it. The checker runs on every edit. Run is off while a problem that must be
   fixed exists.

The checker proves that the drawing is well formed. It cannot prove that the plan is good. The person can.
It also refuses unknown fields in a file someone brings, so nothing hidden can come with it.

### The 18 rules

Rules 14 to 17 are about reading and stand further down.

1. Every step is complete.
2. Names are unique.
3. Arrows point to steps that exist.
4. No circles, except loops.
5. Something can start.
6. A loop goes from a review or check back to a step that changes files.
7. A loop has a limit from 1 to 5: how often the work can go back. A limit of 2 means at most 3 rounds.
8. Two steps never change files at the same time.
9. Every change is followed by a check or a review.
10. A question has two or more answers, and each answer says if the work continues or ends. At a last
    question where no answer continues, the work goes to its end with each of them.
11. Every blank is defined.
12. At most 20 steps. The card of the chat that the work began in does not count.
13. A command that publishes, deploys, deletes or sends something to another computer comes straight after a
    question to the person, and so does an agent step that is told to publish, deploy, push or delete
    something outside the folder. One answer of that question ends the work, and a loop asks it again.

Rule 18: a drawing hides nothing. No text in it has control, direction or other signs that nobody can see. What a
language needs is fine in a brief: the second sign of an emoji, a sign that joins letters, a flag, or another form
of a Mongolian or Japanese letter. So is one invisible mark alone, because such marks come along with copied text.
Two in a row are not, because a row of them can carry a hidden text. Other spaces and line ends, such as the French
no-break space, are fine there too.

In a command a shell reads all of these in another way, so only emoji and joined letters are fine there. After the
first sign of a line, a command has at most 8 spaces in a row, and at most 8 empty lines in a row. At its very end
it may have more, because nothing comes after them. "Fix" deletes what nobody can see. The marks in a person's
answers are taken out when the answers are saved, because an answer can become a part of a command.

The name of the drawing, the name of a step and an answer stand on one line, because they are quoted inside
sentences and receipts. An agent that draws is sent back to write them so. For a person, and for a template
file, it is only worth a look: the drawing still runs, and "Fix" turns the line break into one space.

The server checks one thing more, which the checker cannot know: a model belongs to the agent of its step. A
drawing that an agent made goes back for it, and Run refuses it. The page shows it as a hint. In the code this
is number 19. Number 20 is only ever a hint: the effort of a step is one that its agent would not get. That is so
when the model does not offer it, also when it is the usual model of a step that names none, and at Gemini while the
app does not know the levels of a model. The step then runs with the usual effort.

The page never names a model or an effort that is not really sent. Before a step starts, its plan says what the agent
would get now. From its start on, the step and the receipt say what the agent got: that is saved with the start. A run
from before the app saved it names only the agent. "fast" and "Ultracode" stand behind the effort when the person's
default has them on. When the program of the agent says at the end that another model did the work, that one is named.

The effort of a step is in the file only when a person chose it. A shared template leaves it out, because an older
app refuses a file with a field that it does not know. In drawings and templates of the person's own, an older app
leaves the effort out when it opens them, and the next save there loses it.

### Rules 14 to 17: easy to read

An agent must meet them. For a person's own edits they are only worth a look and never stop Run.

14. A summary of at most 40 words.
15. Step names of 2 to 5 words, with no agent or file names.
16. Every agent and review step says in 1 to 5 words what it hands on.
17. At most 3 steps side by side.

### What an agent may do inside a step

The app decides order, stops, checks and loop limits. Agents only work inside a step. An agent cannot skip a
check or approve its own work.

The checker reads the commands drawn as checks. It does not control what an agent does inside its own step.
T3's default permission lets an agent do anything without asking, so every agent step runs in T3's "Auto"
permission mode. **Auto does not always ask before a risky action.** So pushing is switched off in a run's
folder, and the checker wants a question to the person before an agent publishes, deploys or deletes. An agent
is not locked into the folder of its run: a command can change files elsewhere.

At any question the person can also send the work back with a note to the step before it. This is not a loop
in the drawing, because the person is the limit.

What the person says during a run, in a note, an answer or the chat of a step, is told to every agent that
works after it. It counts more than the goal.

### A step, opened

A click on a step opens a panel with the step's chat, its changed files and what the agent was given. The
chat shows messages, files read, commands with exit code and output, edits, permissions and errors, and each
action is one line that opens. In this chat the work of a finished turn stands open, and a command that failed
shows its output. The chat says how many notes from memory came with the brief, and what the agent looked up
there. A click on a line of a change, or Enter, opens a field, and the comments go together into the next message to the
agent. Above the change stands a list of its files when there are several. The words of a comment that is not added
yet are kept, and stand above the change when their line is gone. When a step gets a new chat in the same run, its
comments go along, and so do the words in the message box when the new one is empty. Filters: Everything, Problems, Messages only, and a search that also
finds text in lines that are folded. A line says where a later round begins, and who sent the work back. A failed step shows what went
wrong and leads to the line, also on the page of its chat. "Copy for debugging" gives a text report. After the step, the person can ask the
same agent about what it did. Run and Escape close the panel, and the keyboard goes to the card.

"What changed", beside a wide drawing, is the short form of "All steps", from the same source: one line for each
thing that happened, also a check that failed and a review that sent the work back. A small message says that
a workflow is drawn, finished, needs the person or stopped by itself, while they are on another page. It is on from
the start, and the messages of the system are off until the person says yes. What came while the window was not in
front, and no message of the system could tell, is told when it is in front again, if it is still so. One
small message is up at a time, because the app lays its messages on top of each other. The
sentence of a check that failed is made once, on the server, so it is the same on the card and in every list.

"All steps" is one log of what every agent, every check and the person did, in the order of time, with the
same filters and search. Its lines look as they do in the chat. It loads the chat of a step when its place
comes into sight, or all of them for a filter or a search, and says where lines are not loaded. What
waits for the person can be answered there, and a note that is typed for it is kept until it is sent or
cancelled, wherever the same question stands. The log says "fixed" only when the same check passed later or
the step came to a good end, and "nothing went wrong" only when all lines are loaded. A line of an earlier
try leads to the chat of that try. "Times" shows the steps as bars on one line of time. The row over
it, and over the page of each chat, leads to any step and back to the drawing.

"Needs you" is one list with two sources: questions from the workflow, and what agents ask in their chats,
a permission or a question. A question with one choice has the same numbered buttons in every place.

Stop on a step stops that agent and pauses the workflow. Finished steps stay. The person then chooses:
continue, do the step again, or end the run.

### Templates and your own rules

A template is a workflow file with a name, "use it when", and blanks to fill in. Four come with the app:
"Build, then review", "Build a feature", "Fix a bug" and "Research a decision". A person makes one by
describing it to an agent, from a drawing of the project, or by bringing a file. "Use your own agent" shows the
instructions for making a template, to copy into any agent. Every template passes the same checker before it
can be saved. Shared templates are plain files in the project (`.combraton/workflows/`), so a team gets them
through git.

A short text per project is added every time an agent draws, for example "Always run the tests before
asking me". It stands at the end of the page Templates. The answer that makes a new copy ready for a run stands after it.

## Folders

- A plain chat works in your own folder. "New worktree" gives it a separate one.
- A workflow run gets its own folder. It starts from the files in your project's folder as they are now,
  including changes not committed, so added steps see what a chat did there.
- Steps that change files run one after another. Steps marked "only reads" may run side by side. T3 cannot
  enforce that, so the app compares the files before and after. If such a step changed something, the change
  is undone and the step says so.
- A new folder lacks ignored files such as `node_modules` and `.env`. The first time, the app asks once per
  project which command prepares the folder and which ignored files may be copied. Nothing secret is copied
  without a yes. The command runs once for each run folder, not once for each agent.
- **Merge** puts the difference into your folder, not committed. If one of those files changed there
  meanwhile, nothing is touched, the path stays, and the app says which files clash.
  It brings only what the list before it showed. A paused run can be merged as it is, and that ends it.
- **Keep as a branch** puts the difference into the project's git repository as a new branch with one commit.
  **Open a pull request** sends that branch away. Both only after a question that says what goes where, and
  only from a click of the person. No tool of an agent, no step and no message from Telegram starts them. This stops
  the plain ways and is no wall: see "only a person decides" in `decisions.md`.

## Branch

One mechanism with two buttons:

- **Branch from here** keeps this step and runs what follows again, with your note.
- **Redo this step** goes back to just before it and runs it again, with your note.

In the tab **Given** of a step, the person can also change or remove what the step was given: its text, the
goal, what steps before it handed on, and notes from memory (these only removed). **Branch from here with
these changes** then does this step again with them, and so does **Redo this step**. They hold for this step
on the new path and nowhere else: not in the drawing and not in a template. What the step notes as decided
with another goal or text is told to no agent before the person confirms it. A changed hand-off holds until
the step that it is from runs again. What the app tells every agent cannot be changed.

On the receipt, **Branch from a step** is the first of the two with a choice of the step.

Both make a new folder from the right saved point, reuse earlier results, and leave the first path as it was.
A run has at most one second path, and only one of the two can be merged. When a step is redone, the person
can choose another agent, model or effort for it. A new agent gets the earlier results and your note as text. The
conversation itself is copied only when the same agent continues, which in a plain chat is always so. If T3
could not copy it and gave the agent a written history instead, the app says so.

## Colours

Green means a command passed on the files that are there now. New files that a command itself added do not
count against it, and ignored files are not compared. Nothing else is green, not even an approval by a
reviewer or a result taken over from the first path.

## Receipt

Asked, Done, Proved (command and result), Not proved, Decisions, notes from the agents, and cost and time.
Cost is shown where the app knows it. Where it does not, it says that, and blames no agent for it.
Merging with something not proved is allowed after a clear warning that lists it.

## When things break

Agent signed out, agent crashed, usage limit reached, server restarted, a command that cannot run, a folder
that is gone: each pauses the run, with its own message and the next thing to do. A merge that clashes touches
nothing and names the files. Changes you have not committed are no problem: a run starts from your files as
they are. A stopped step is never shown as finished.

## Build order

Each stage ends with something you can open and use.

| Stage                  | Result                                                                                        | Today              |
| ---------------------- | --------------------------------------------------------------------------------------------- | ------------------ |
| 1. Base                | T3 Code under our name, our own data folder, nothing sent to the T3 team, agent files, checks | Exists             |
| 2. First real drawing  | A two step drawing runs real agents, and a branch from step 1 works                           | Exists             |
| 3. Full drawing        | An agent draws, the checker, editing, loops, questions, the step chat                         | Exists             |
| 4. Branch and compare  | Two paths run and compare                                                                     | Exists             |
| 5. Memory (CBR v1)     | Notes, "may be out of date", "what this step was given", who used it                          | Exists             |
| 6. Receipt and release | Receipt, templates and the template maker, error states, one start command                    | Exists, no release |

## Known risks

- **Claude subscription rules.** Anthropic's public pages do not say clearly whether a product built on its
  Agent SDK may run on a person's own subscription. An API key works either way. This needs an answer before
  a public launch.
- **T3 Code changes every day,** and its workflow engine is experimental. We stay on v0.1.17 until we update
  on purpose.
- **Size.** T3 Code is very large. Work stays in our folder unless [SEAMS.md](SEAMS.md) says otherwise.
- **Memory may not help.** A small test showed that agents follow a memory they are given. It did not show
  that the right memory is picked in a large project after weeks of use. V1 records for every memory who got
  it, who looked it up and who acted on it. If memory makes no difference, we remove it.
- **No signed Mac app.** V1 opens in the browser from one command. A Mac app can be built from the source,
  and Apple has not signed it.
