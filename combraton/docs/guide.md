# How to use Combraton

Combraton runs coding agents on your own computer. It can show the work as a drawing: steps, checks, loops
and the places where it stops for you. The [README](../../README.md#start-it) says how to start the app.

## Before you start

- Your project must be a folder that git keeps track of, with at least one saved version (a commit). An
  agent can read and run the files of a git submodule, but its changes there never come into your folder. The
  merge names the submodule then, but not for new files that the submodule itself ignores. A project with Git
  LFS needs the program `git-lfs`. A run never downloads large files, so run `git lfs pull` in your project
  before it.
- On Windows, GitHub runs our tests and starts the built server. Real agents, the desktop app and Telegram are
  not tested there. The commands of a drawing run in `cmd.exe` there, not in a Unix shell.
  It runs several lines one after the other. A block over several lines does not run: write it on one line.
- We tried real agents with Claude Code, Codex and MiniMax. Gemini and Telegram were tested only against made
  up services so far. [Status](../../README.md#status) says when.
- When an agent opens a web page in the app for the first time, the app first downloads a small Chrome of about
  200 MB into its data folder. That first try can fail, and the next one works.
- An agent works in a separate folder for each run but is not locked in: a command can change other files. It
  can also run the app's own commands, such as the one that takes a project out of the app.
- The steps of a drawing do not ask before each command. They use the [Auto
  mode](../../docs/user/permission-modes.md), which does not always ask before a risky action. Gemini does ask
  when Auto is not available for your account. Use drawings in projects you trust.
- A check's command runs with your own rights and asks nobody. Agents and commands can read a `.env` that you
  let the app copy.

## From a goal to a drawing

**New chat** asks in which folder the agents work, with your current project first. **Open another folder** adds
one, and **Skip: chat without a project** starts a chat that has none. The **+** beside a project does not ask. The
folder stands over the message box, with **Change** beside it.

Under the text box, choose **Workflow**: the controls of a normal chat go out of sight. In a chat without a project
you choose a folder first, and what you wrote comes along. Only words with a pasted secret in them never go to
another computer: they stay in the chat before. The app says at once when no run can work in a folder: your home
folder, a whole drive, one with several projects in it, one without git or without a commit, or one that git ignores.
A run starts from the files in your project's folder. Then take one of two ways.

- **Draw it for me.** Write your goal and press **Draw the workflow**. You can choose the agent under **Drawn
  by**, and its **Model**. A workflow takes only text for now. Drawing takes a minute or two, and you can leave
  the page. If it fails, press **Let it draw again**.
- **A template.** Choose "Build, then review", "Build a feature", "Fix a bug" or "Research a decision", or one
  of your own further right. Fill in its fields and press **Show the drawing**. **Cancel the template** goes
  back.

Nothing runs until you press **Run**. If the chat already had messages, it is the first card of the drawing.

A normal chat can grow into a drawing too, once its agent has answered:

- Under the answer, **Add a review** puts another agent behind the chat. It sends the work back while it finds
  problems. **Try another way from here** asks what should be different. It starts from your files as they are
  now, with what the chat changed.
- In the **Drawing** of the chat, **Agent**, **Review loop** and **Check** add the first step.

The goal of that drawing is what you wrote in the chat. Each run reads it anew when it starts, and keeps it. Keys
and passwords are left out of it. Read it under **Read the goal** before you press **Run**. When that work is
over, the chat can grow again, and **Last drawing** leads back.

The chat itself stays as it is. A chat with a folder of its own (a worktree) cannot grow: bring its changes into
the project first. A chat with an agent that no drawing knows cannot either.

## The panel beside the drawing

Beside a drawing stands **The whole workflow**: its name, where it is, the tab **Chat** to ask about all of it, and
the tab **Plan** with everything about the drawing. **Runs** lists every run, and **Changes**, **Result** and **Schedule**
come when there is something in them. A drawing that cannot run yet opens on the Plan. A click on a card opens that step in the same place. **Back to the whole workflow** or Escape leads
back. The button at the top right hides the panel, and **Show the whole workflow** brings it back. The app remembers
this in your browser. In a small window the panel lies over the drawing, and **Show the drawing** closes it.

## Change the drawing

- In the **Plan**, write what should be different into **Change the drawing** and press **Send**. An agent draws it
  again. Then keep the new drawing or press **Go back**.
- Click a card to change that step. The **plus** on the arrow below it adds a step there: a review, an agent, a
  command or a question to you. The three dots at the top of the panel can do the same. At the top you choose the **Agent**, its **Model** and the **Effort**, which is how hard it
  thinks. The list of models has a search. The levels are those of the model, and an agent without a choice says
  **Not offered**. When you take a model without the level that you had chosen, a line says so. The card shows the
  model and the effort that will be used. Without a
  choice it takes your default. In **Settings** under **Default for each
  agent** you choose that for every agent. Below what the step is told, each line says what is set, such as **Files**
  or **Loop**. Press a line to change it. **Rename**, **Move earlier**, **Move later** and **Remove step** are behind
  the three dots at the top. The two arrows at the bottom, **Undo** and **Redo**, take edits back and forth.
  Where the window is so narrow that an open step covers them, they stand at the top of that step.
- In a long workflow a step may get only the beginning of what much earlier steps said. A step that needs the whole
  text of one of them, such as the plan, gets an arrow straight from it.
- When a step does not say what to do, or a check has no command, its card is yellow. Open it and press **Write it
  for me**: an agent writes only what is missing, and changes nothing else. You can go on with other steps, or
  press **Stop**. Then press **Keep it** or **Go back**. What you type there meanwhile stays. Where both of you
  wrote in the same field, you say whose words you want. **Fix it** mends what the app can mend by itself, at once and without an agent.
- What needs more than one step to mend has **Propose a mending**, in the step and in the **Plan**. Claude Code or Codex
  then writes a change in the chat of the workflow. You read there what it would do, with every command in it.
  Only **Apply** changes the drawing, and **Take it back** undoes that. **Discard** leaves everything as it is. The
  **Plan** keeps who asked for a change, who proposed it and which steps are others since.
- **Change the goal** opens the start again with your old goal, and an agent draws anew. When the new drawing
  is there, the old one goes to the archive. It stays where it is if it was changed or started meanwhile.
  A drawing that you made from a chat has no such button: write in the chat, and its goal changes.
- **Name and summary** in the **Plan** changes how the drawing is called. **Save as template** keeps it for the
  next work.
- The line over the drawing says how many rules passed. Click it, and then **Show the rules**, to read every one.
  They show that the drawing is well formed, not that it is a good plan. The checker can also miss a step that publishes,
  deploys or deletes.

You can change a drawing only before its first run. For another try, use a new path or start a new
workflow. Anything listed to fix stops the run until you mend it. A line with **Worth a look** does not. Read
the command on each **Proof** card before you press **Run**. The **Plan** lists all of them. Open one to read it
whole. The panel of a check shows its command whole too, as it will run with your answers, and **Next command** and
**Before** lead from one to the other. What you read there counts. While a line of one was never in sight, large enough to read, the bar says **1 command to
read** and leads there. **Run** starts nothing before each line was in sight for a second, and a changed command
begins anew. The time stands still while a menu or a window lies over it. Until then a press opens the commands in the
**Plan**, and you press again when you have read them. What agents run themselves is not listed.

The first run in a project shows **Before the first run**. Each run works in a fresh copy of your project. Say
which command installs what the project needs, such as `npm install`. On Windows, `python` can be only a link
to the Microsoft Store: then install Python first. Tick files that git leaves out, such as `.env`, only if the
work needs them: they may hold passwords or keys. Then press **Save and run**. If the app or the computer
stops hard while that command runs, it runs a second time after the next start, in a new copy.

You can change the answer later: open **Templates** and press **Before a run** under its title. The next run takes
it. Copies of earlier runs keep the files they got.

A run does not start while your project or its last commit has a link that leads to real files outside of the
project, because a command could change them there. When a file that you ticked is a link, the copy gets what it
leads to. Only the links to programs in a ticked Python environment stay, such as `.venv/bin/python`, because
some start only from their own place, and a command could still write into those programs. The app does not see
links that come later: from an older commit or another branch, from your own install command, or to a disk that you
plug in during the run. Install packages instead of ticking a `node_modules` with links to a shared store, because
the copy lacks what lies beside them there.

## The cards and their colours

A card shows who does the step, its name and one line. **Proof** is a command that checks the work. **You** is
a question to you.

| The card says               | What it means                                                 | Colour |
| --------------------------- | ------------------------------------------------------------- | ------ |
| nothing                     | The step has not started                                      | Grey   |
| Stops for you, Needs you    | A question will wait for you there, or waits for you now      | Yellow |
| Working                     | An agent or a command is at work                              | Blue   |
| Needs a fix, Has no command | The step cannot run yet. Open it to mend it                   | Yellow |
| Being written               | An agent writes what is missing, because you asked            | Blue   |
| Failed                      | The step did not succeed                                      | Red    |
| Stopped, Finished, Answered | It was stopped, it is done, or you answered                   | Grey   |
| Taken over, From ...        | From your chat, the first path or an older run, not run again | Grey   |
| Passed                      | A command passed on the files that are there now              | Green  |

Green means only that. A review is an opinion, so an approval is never green. If files change after a command
passed, the green goes away. A command that changes existing files itself never turns green. New files that a
command added do not count against it, and the receipt lists them with the changed files. Files that git
ignores are not looked at.

Every agent says what it could not look at or check. A review that approved all the same reads **Approved, but not
everything was checked**, and each thing stands under **Not proved** on the receipt, in the words of the agent and
with the name of its step. The app shows what the agent says. It cannot notice what an agent does not say.

Click a card to see what happened. **Chat** shows the whole step, **Changes** shows the files and **Given**
shows what the agent was told. In **Changes**, click a line to comment on it, or drag over several.
With the keyboard, the arrows go from line to line, Shift takes several and Enter opens the field. Your comments
wait in the message box of the chat and are sent together. What you typed and did not add yet stays, also when you
close the panel or the line changes. When **Redo with a note** gives the step a new chat, your comments go along.
**Search this chat** shows only the lines with your words: what was said,
commands and what they printed, and names of files. It works together with **Everything**, **Problems** and
**Messages only**. Escape empties it. **Copy for debugging** makes a text to share. Read it before you share it.

**Run** closes an open step, so that you see the whole drawing begin. Escape closes it too, wherever the
keyboard is, and the keyboard goes to the card of that step. Escape does not close it while you have words in
a field there. What you typed and did not send is there again when you open the step. On the receipt and under
**Compare**, Escape leads back to the drawing.

When a drawing does not fit on the screen, the line over it says which steps you see, such as **You see steps 3 to 10
of 12**, and who is at work. **2 above** and **2 below** lead to the others, one step at a time. During a run **Show
who is at work** brings the working steps back into sight. Where there is room, a small picture of the whole drawing
stands over the zoom buttons, with a frame around what you see. **Fit** shows all of it.

**What changed**, at the left of a wide drawing without the panel, lists what happened, the newest on top: what each step gave,
which check failed, and which review sent the work back. **All steps** tells the same with every detail. A line
about a step that changed files opens its **Changes**. The other lines open its chat.

The full chat of a step says whose it is, and leads back to the drawing and to the whole workflow.

## Ask about the whole workflow

**Chat** at the top, and the first tab beside a drawing, is one chat about all steps. Ask why something was done, what a
step found, or what is still open. You can ask before a run, during it and after its end. In the archive you can only
read the chat.

- The box says **To the whole workflow**. The box of a step names its agent and its step, **and nobody else**.
- **It changes nothing by itself.** It cannot answer a question that waits for you, allow something, merge or push. What
  waits stands above the box as a line that leads to its place.
- Say what should be different, and the agent can propose a change. A box in the chat then shows each step that is new,
  changed or removed, with every command and every new instruction. **Only your press on Apply does it**, once all of it
  was in sight for a moment. **Discard** leaves everything as it is. When the run has moved on, the box shows the part
  that can still be done.
- Beside the box the drawing shows the change: **New**, **Changed** and **Removed** stand on the cards, and the line over
  it says that it is only proposed. **Show the drawing as it is** leads back, and **See it on the drawing** shows the
  change again. On a narrow window **Apply** and **Discard** stand under that drawing too.
- What you applied stands in the chat as a line that counts what was new, changed and removed. Until a step begins, or is
  changed again, its card says **Added** or **Changed** with the time. **Show in Plan** leads to who asked for it and
  what it did.
- **Take it back** on that line is a new change: it first shows what it would do, and you read it before you press. It
  gets a line of its own. When a step had begun already and only a part went back, that line names what stayed. After the
  end of a run it can be too late, and the box then says so.
- **Ask about it** under a result opens the chat with your question begun. Nothing is sent before you send it.
- While an agent makes the first drawing, the chat says who draws, since when, and which files it has looked at so far.
- The agent reads the drawing, the run and a copy of the files. Under an answer stands what it looked at. A name of a
  step in an answer leads to its card.
- In the box, beside the button that sends, stands who answers. Another agent or model answers from your next question
  on, and Gemini cannot yet.
- **The chats of its steps** lists the chat of every agent. What you write there goes to that agent alone.
- The box takes no pictures or files yet.
- When the connection was lost while you sent something, the chat shows whether it arrived. If it is not there, press
  Send again: what still stands in the box arrives only once. Words that you type into an empty box are a new question.

When the page loses its connection to the app, it says since when. What you see is from then, and the run may have
gone on. The page tries again by itself.

A small message says when a workflow finished while you are on another page of the app, and leads to the receipt.
One that needs you, or that stopped by itself, leads to its drawing. A drawing that is there, or that could not
be drawn, says so too. When you look at another program, the message waits until you are back. The
messages come one at a time, first what needs you. If more than three wait, those of one kind become one, such as
"10 workflows finished." There is no message for what you ended or
stopped yourself. To have none, turn off **In-app notifications** in **Settings**.

Keys work on a drawing without a click first: the arrow keys go from card to card, **F** fits it, **N** opens **Needs
you**, and Cmd+Enter (Ctrl+Enter on Windows and Linux) runs a draft. **?** or the button **?** at the top shows them
all. They do nothing while you type, and in a chat a letter goes into the message box. When a panel leaves little
room for the drawing, the sidebar folds until you close the panel.

## Answer a question

An answer puts nothing into your folder, also not **Keep it**. Only a merge does.

What waits for you is in **Needs you** at the top of every drawing and every chat, with the number. It opens
beside the chat and closes with Escape, and what you were writing stays. It is also under **Waiting for you** in the
sidebar. That part of the sidebar is there only while something waits, and a row in it opens the drawing, at the
card that waits. During a run, **Answer** at the bottom leads to **Needs you** too. With two paths each row says which one
asks, and what the path on your screen asks stands first. A question has numbered
answers: press the button. Its number on the keyboard works
too, once you have clicked the card of the question or opened **Needs you**. **Send it back with a note** returns
the work to an earlier step. **Say something else** opens a line for an answer of your own, and the work goes on with it.
Words that are the same as a ready answer are that answer, so "stop here" ends the work where **Stop here** does.
The line is not there when no step comes after the question. **Later** makes the question one line on your screen. It still waits,
and it keeps its number at the top.

An agent can ask too. When it asks one question with ready answers, you answer in the same way: on the card, in the panel of
the step, in **Needs you**, in **All steps**, in Telegram or in its chat. **suggested** is what the agent would take. The card has
only the answers, the other places also show what the agent says about each: **What do these mean?** on the card leads there. For anything else, such as several questions at
once, press **Answer in the chat**. Only the first answer counts, wherever you give it. **Needs you** lists below what you answered.

When an agent asks for a permission, the numbers are the same everywhere:

- **1, Allow once:** yes, only now.
- **2, Don't allow:** no.
- **3, Allow for this run:** yes, and yes by itself each time an agent of this run asks for exactly the same command in the same
  folder. One letter more is a new question, and so is the same command when the agent gives a reason for it and gave none
  before. It ends with the run, and a new path begins without it.

**Allow for this run** is in the panel of the step, in **Needs you** and in Telegram, not on the card. It is
there only for commands of Codex and Claude Code, because the other agents do not say in which folder a
command runs. **You see it rarely.** Codex checks most commands itself in a run. With Claude Code it is there
only when Claude Code asks for every command, which happens where it cannot run in its auto mode. In auto mode
it asks only for what its own check or a rule of yours stopped, and that you answer each time. Even then it is
missing for commands joined with `&&`, for one that touches a file outside the folder of the run or goes on in
the background, when Claude Code warns of something, when a helper of Claude Code asks, and when a rule or a
hook of yours says that you want to be asked.

When an agent wants more than to run the command, such as other files, the network, no sandbox or to go on in
the background, you read what it wants above the buttons, also in the full chat, and can allow it only once,
and Telegram sends you to the app. The panel of every step of that run lists what you allowed, with **Take
back**. Each yes that the app gave is named there, in **All steps** and in the receipt. Only the command is
compared: when a file that it starts has changed, the same command does something else.

**Always allow this session** in the full chat is wider than all of these, and the receipt does not name what it allowed.

What you say during a run, in a note, an answer or the chat of a step, is told to every agent that works after
it. It counts more than your goal.

## When a step waits or fails

With an arrow back, a failed check or review sends the work back by itself, up to its limit. Then the run
pauses. Without an arrow back, a failed check pauses it at once, and so does a command that could not run at
all. **A review without an arrow back does not
stop the run:** its card says Finished, and its line says Not approved.

The bar under the drawing says that the run is paused. **Decide what to do** opens the step at which it stands,
with the question at the foot of its panel. When no step has started, it stands with the whole workflow. A
note that you began stays while you look at other steps.

At its limit you see both sides: what the review asks for, and what the agent said last. They can disagree, for
example when the review wants more than your goal says. Then you decide.

| What happened                                   | What you can press                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| **Stop**, a restart, or an agent did not finish | **Continue** or **Redo with a note**                                            |
| A check did not pass                            | **Send it back with this note**, **Run again**, or **Go on** without this proof |
| A review still wants changes                    | The same three. Going on is then without its approval                           |
| You pressed **Stop** during a check             | **Run again**, **Go on** without this proof, or send it back with a note        |
| The app stopped during a risky command          | The same three. The command may have done its work already                      |
| A check's command could not run                 | Make it work, then **Run again**                                                |
| Getting the copy ready failed                   | **Try again** or **Change the command**                                         |
| The app could not go on, at no step             | **Try again**                                                                   |
| An agent is signed out                          | **Sign in** (MiniMax: **Open the settings**), then **Continue**                 |
| A usage limit is reached                        | **Continue** when the limit is reset                                            |
| A step would be told more than 120,000 letters  | Shorten what the sentence there names, then **Continue**                        |
| The run's folder is gone                        | Only **End the run**                                                            |

While a check works, its panel shows what the command prints, at most the last 200 lines. Scroll up and the
lines stand still until you follow again. Afterwards the panel shows the end of it, from the line that failed,
and **Show all** the rest. What looks like a key or a password is hidden there.

**End the run** is always there too. It keeps finished steps and their files. **Redo with a note** on a step
that changes files first puts the files back to how they were before the step, also what you changed there
since. The app names the time of a usage limit if it knows it.

## Try a second way

Open a step that is finished, failed or stopped, and press **Redo this step** to run it again. On a finished
step with steps after it, **Branch from here** keeps it and runs only what comes after. Say what should be
different, or leave it empty. **Try another plan** at the end of **All steps** asks the same at once: it keeps
the last step before the work was built, and you can choose another one. What you write there stays when you close it. When you redo an agent or a review, you can choose who does it, and with which effort. The new path
has a folder of its own, and the first one stays as it is. There is room for one new path.

You can also change what the step was given. In its tab **Given**, press **Edit** or **Remove** at its text, your
goal, what a step before it handed on, or a note from memory, which you can only remove. What you removed
stays there, crossed out, until you press **Put back**. Then press **Branch from here with these changes**: the
step runs again on the new path with that, in each of its rounds. **Redo this step** takes your changes along
too, and every other way to a new path says which ones do not go along. If a step before it runs again on the
new path, its new result takes the place of the one you changed. No other step is told of your changes, and the
drawing and your templates stay as they are. A decision that this step notes with another goal or text is told
to no agent until you confirm it in the memory. On the new path, **Given** marks what you changed, and the
receipt and the comparison name it.

The drawing then opens and shows both: the steps they share on top, and below them the first path in grey beside the
**New path**. The switch above it shows one of them alone, and a reload keeps your choice. A narrow window
opens on the new path. While the path that you do not see goes on, a button at the bottom says so, such as
**The first path is working**, and shows it. A check among the shared steps passed only on the first path. It proves nothing for the
new one.

**Compare** puts both side by side: what each tried, each check, what is not proved, size, time and cost.
Press **Take the new path** or **Take the first path** to merge one. With only one path, press **Merge into your folder**. You see the files
and what is not proved first. If something is not proved, the button says **Merge with N things not proved**.
That list also names files in which the path takes away lines that you had not committed, because git has no
copy of them, and it says when your folder has changed since the work started.
The changes are not committed. Merging a paused run ends it. After a merge, both ways to start a new path
are off.

**A clash** happens when a file changed in your folder since the work started, and the path changed it too.
Then nothing in your folder is touched, and the app names the files. Put your own changes aside, for example
on a git branch, and take the path again. Or copy what you want by hand.

Files that git ignores, such as `.env` or `node_modules`, are not compared, and a merge does not bring them.

## Run it again

When a run is over, press **Start again**. The old run stays as it is, and **Runs** beside the drawing lists them all.
Only one run of a workflow can be open at a time.

- **Run it again** takes the drawing and the goal as they are now, and begins at the first step.
- **Start from a step** is a new run too. The steps before it keep their results and do not run again. You press the
  card where it is to begin, and read what is taken over and what is not. After a failed step, that one is offered first.
- **Copy with a new goal** makes a new draft with the same steps. You read it first, and no result is taken over.

**A schedule** starts the same workflow by itself. Open the **Plan** and press **Make a schedule**: on every weekday, on
days you choose, or every few hours, with the longest time that a run may work. You read its goal and commands, then
press **Switch on the schedule**. It never merges and never answers for you. [Your projects](#your-projects) says where
all schedules stand.

## The files that change

In a normal chat, press the line under an answer, such as **2 files changed**. In a workflow, open **Changes** beside the
drawing, which has the files of all steps and says which step changed each, or **Changes** of one step. Open a file to
read it line by line, also while the agents work. A changed picture is shown as a picture. **Open at line** opens the
file in your editor, at the first line that changed. You choose the editor beside **Open the folder**.

## The receipt

When a run is over, press **Receipt**. It begins with the **Result**: the last answer of an agent, the changed
files, and files outside of the project that agents told of. Then comes what was **Not proved**, each line with
who says so, and what was **Proved** by a command. Below stand what was **Asked** and **Done**, your
**Decisions**, notes from the agents, and cost and time. The app does not read the cost of an agent yet, and says so there.

Read **Not proved** before you merge: it lists what an agent did not check, steps that did not finish and
changes that no command checked. Its first lines stand beside the button that merges too, here and in
**Compare**. "No file was changed in this project's folder" is said of that folder alone: an agent can have
made a file elsewhere, when you asked for one. **Show as plain text** shows the receipt without its layout, and
**Copy text** copies that. What looks like a key or a password is hidden in both.

**Branch from a step** starts a new path from here. Choose the step to go back to: you see what is kept, what
runs again, and what that cost the last time. A kept step can still work again when a later one sends work back,
and then it says so.

**Keep as a branch** makes a new git branch in your repository with one commit: the changes of this run. Your
files and the branch you work on stay as they are, and nothing leaves your computer. You can change the name
and what the commit says. A branch that is there is never written over.

**Open a pull request** sends that branch to your remote and opens a pull request there. **This leaves your
computer.** So you first see where it goes, under which account if the app knows it, the files, commits of
yours that the remote does not have yet, and what is not proved. Read the title and the description, and change
them as you like. Paths of your computer, names of chats and notes of the memory are left out of what the app writes. It
cannot know every secret, and the changed files go as they are. If you are not signed in, or there is no
remote, the app says what to do.

Both take what the run changed, and no tags. If a file also has lines of yours that are not committed and git cannot
take them apart, the question names the file, and a pull request waits until you tick that you have read it.
When an agent copied something of yours in other words, the app cannot notice it, so read the changes. Commits
are never signed here, and the question says so if your settings ask for it.
These two buttons are for you: no tool of an agent presses them, and neither does a message in Telegram. They do
not stop an agent in a normal chat from using git or its own tools as you allow it there.
[What only you decide](#what-only-you-decide) says how far this goes.

## Your projects

Press the name of the project at the top of a drawing or a chat to see its page. **Earlier** has the work that
ended, with how it stands: merged or not, and whether a command passed. **Now** has what waits for you, works, is
paused or is a draft. A line between two cards says that a note of the earlier work was given to the later one. **New workflow** opens a message
box with **Workflow** chosen. On a drawing at its smallest, one more press of **-** leads there too.

**All projects**, at the bottom of the sidebar, is a table of every project on every connected computer. What needs you
stands on top. A computer that is not connected is named, and its projects show when it is back. **Open a folder** adds a project. The small button beside **All projects** chooses which projects the
sidebar shows. On our pages the key **P** opens the project, and **G** all projects.

**Schedules** stands above it as soon as one workflow has a schedule, which you make in its Plan. The page lists when
each one starts next and what became of the last time. **Pause** stops the next starts, and a run that goes on is left
alone. A schedule that paused itself stands on top and says why. A run that a schedule started waits for your answer
like every other, and **Needs you** says that it came from the schedule. Until that run is over the next times are skipped.
**Run it now** shows you first what would run, and starts only when you press **Run**. That run is yours: it has no limit,
and no time of the schedule is used up. **Scheduled tasks** in the settings are something else: each of them starts a
single chat.

## Memory

A note is a short text about a project: a **Decision**, a **Finding**, or what was **Rejected**. Agents in
that project are given the notes that fit their work, whichever agent wrote them.

- Agents write notes when they finish a step, and in any chat of the project. An agent that draws writes none.
  On the receipt, **Keep** or **Drop** them. What an agent notes reaches later agents before you confirm it.
- Under an agent's answer in a chat, **Save to memory** keeps a marked part or the whole answer.
- **Memory**, at the top of a drawing, opens the page of the project. There you can **Add a note**,
  **Confirm**, **Change** or **Drop** one, and search. A note that you typed and did not save is still there when
  you open its window again. **Cancel** drops it.
- When a note rests on something you wrote yourself, it says **You said** with all that you wrote for that work: your
  goal, the blanks you filled, your changes in words, your messages to its agents, and what you chose at its
  questions. When that work is done, later agents keep to those words without a click of yours, and what you
  write today counts more.
- You see these words only while the app is sure that it has all of them, in the order you wrote them. Otherwise the note
  is a hint like any other. The common cases:
  - The work began in a normal chat.
  - You changed a text, a name, a step or an arrow by hand.
  - An agent asked you something in its chat.
  - Two runs of the work got different answers from you.
- **Drop** or **Change** on such a note takes your words back from all notes of that work.
- A text you paste into a goal counts as your own words, also in later work. If that is wrong, press **Drop** on the
  **Memory** page.
- Any other note you have not confirmed is only a hint for the agents. A confirmed one counts like your own words.
- **May be out of date** means a file that the note is about changed or went away. The button on such a note
  says **Still true**.
- An agent on one path is not told the notes of the other one, also when it searches. After a merge, no agent
  is told the notes of the path you did not take until you confirm them.
- **Turn off for agents** stops it: agents then get no notes and write none.

## Templates

A template is a drawing you can use again. It asks you for what is different each time. **Templates**, at the
top of a drawing, lists them. **New template** makes one from your description, from one of your workflows or from
a file, and **Use your own agent** lets any other agent write one. From a workflow, you tick the names, files, versions and commands that it should ask for.
**Edit** opens one on the canvas, where you change it like a draft and then press **Save template**; one that comes
with Combraton is saved as your own copy. You can share it with the project as a file in the project's folder. That file has no efforts, because an older
Combraton could not read it. At the end of the page, under **Your rules for drawing**, you write what every agent that draws in this project should follow.

## MiniMax and Gemini

- **MiniMax:** in **Settings**, **Providers**, choose **Add MiniMax** and paste your MiniMax key. The key is
  kept on this computer and sent only to MiniMax. MiniMax works through the program `claude`, which must be
  installed, not with your Claude login. A program in the project could read the key, so use MiniMax only in
  projects you trust.
- **Gemini:** it works through Google's Antigravity. [Set it up](../../docs/user/providers-antigravity.md)
  in the settings. In a drawing it is called Gemini. On a new path it gets the earlier chat as text.

## Telegram

Your own bot can write to you when a workflow needs you, failed or is done. Open **Settings**, **Telegram**.
Make a bot with `/newbot` at @BotFather, paste its key, press **Connect**, write any message to your bot and
**Allow** the number the page shows. It works only while the app runs.

You answer with a button or with words. The message says what your words are: a note with which the work goes back,
or your own answer.
Someone you allow can continue, redo or end a run, and let an agent run a command on your computer. Very long
commands and questions, and those of an agent without ready answers, you answer in the app. Questions, commands, results and a short
receipt go through Telegram's servers.

## What only you decide

Some buttons are only for a person: the answer to a question or a permission of a run, letting a paused run go on
(**Continue**, **Go on**, or another try with or without a note), a second path, **Merge**, **Keep as a branch**, **Open a pull request**, removing the folder of an old run, changing a drawing, by hand or in words, the rules for
drawings, saving, confirming, changing or dropping a note, and connecting Telegram or allowing an account there.
In the chat of a step, writing, answering and giving the agent more rights are yours too. The app knows a person by
how the window or the phone was connected.

- **In a normal chat, one that belongs to no workflow, this does not hold.** A key can write there, answer
  questions and say yes to permissions, and agents have a tool that answers questions of other chats.
- A key that `combraton auth session issue` makes is for scripts. It can start work with a goal or a finished
  drawing, start and end runs, and read. It cannot do what stands above, and it gets no code that links computers. What it pairs or
  links with a normal code is a program too, and so is everything that is paired from there. The answer is
  then: "Only a person can do this, and this key belongs to a program. Press this in the app."
- `combraton pair`, `combraton auth pairing create` and `combraton auth session issue` give out nothing when the
  running app started them itself, for an agent, for the command of a check or in the terminal inside the app.
  Use a terminal outside of the app, or **Settings**, **Sharing & access**. In a container where the app is the first
  program, a terminal in `tmux` or `screen` can count as inside too: use the settings there.
- An app that was paired with a link from the settings or from `combraton pair` is taken for you, whoever used the link. So look at **Settings**,
  **Sharing & access** from time to time. **Revoke** ends what you do not know.

**This stops the plain ways. It is no wall.** Agents run as the same user of your computer as the app. A program that
wants to can read the app's own files, with its database and the secret that signs keys, or start itself again so
that the app is no longer above it. Let agents work only in projects you trust, and read what they ask for.

## Close, restart and archive

- Closing the browser tab stops nothing. Ctrl+C in the terminal stops the app. In the Mac app, closing the
  window stops nothing and quitting stops the runs. It asks first when a run is at work, a schedule is on or your
  last changes are not saved.
- No schedule starts anything while the app is closed, and what it misses is not made up for.
- After a start, open runs go on. Some pause and wait for **Continue**. An open question stays.
- A command that was at work when the app stopped runs again after the start, and its card says so. One
  that looks as if it can publish, deploy, send or delete something, or that you were asked about right before,
  does not: the run pauses there and you decide.
- A drawing that was still being drawn is not drawn again by itself. Press **Let it draw again**.
- To put work away, point at its row in the sidebar and press the archive button. It shows only then, and not
  while a run is open. **Unarchive** is on the work's page, and in **Settings** under **Archive**.
- The files of a run stay on your disk until you remove them. **Settings**, **Maintenance**, **Folders of old
  runs** shows how much room each takes. Only work that is already in your folder is ticked at first. What was
  done can still be read afterwards, but that run cannot go on, and you cannot start a new path from it.
