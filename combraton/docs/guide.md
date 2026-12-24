# How to use Combraton

Combraton runs coding agents on your own computer. It can show the work as a drawing: steps, checks, loops
and the places where it stops for you. The [README](../../README.md#start-it) says how to start the app.

## Before you start

- You need a project that is a git repository with at least one commit. Projects with git submodules are not
  supported. Git LFS and Windows are not tested.
- We tried real agents with Claude Code and Codex. MiniMax, Gemini and Telegram were tested only against made
  up services so far.
- An agent works in a separate folder for each run but is not locked in: a command can change other files.
- The steps of a drawing do not ask before each command. They use the
  [Auto mode](../../docs/user/permission-modes.md), which does not always ask before a risky action. Use it in
  projects you trust.

## From a goal to a drawing

Open a chat in your project. Under the text box, choose **Workflow**: the controls of a normal chat go out of
sight. A run starts from the files in your project's folder. Then take one of two ways.

- **An agent draws it.** Choose the agent under **Drawn by**, and its **Model** if you like. Write your goal
  and press Send. A workflow takes only text for now. Drawing takes a minute or two, and you can leave the
  page. If it fails, press **Let it draw again**.
- **A template.** Choose "Build, then review", "Build a feature", "Fix a bug" or "Research a decision". Fill
  in its fields and press **Show the drawing**.

Nothing runs until you press **Run**. If the chat already had messages, it is the first card of the drawing.

## Change the drawing

- Write under **What should be different?** and press **Change it**. An agent draws it again. Then keep the
  new drawing or press **Go back**.
- Click a card to change that step, or to add a step after it. A step is an agent, a review, a command or a
  question to you. **Undo** and **Redo** take edits back and forth.

A line that starts with **To fix** stops the run until you mend it. One with **Worth a look** does not. Read
**Commands it runs on your computer** before you press **Run**.

The first run in a project shows **Before the first run**. It asks for a command that gets a new copy of your
project ready, and which files that git ignores to copy into it. Such files may hold passwords or keys. Then
press **Save and run**.

## The cards and their colours

A card shows who does the step, its name and one line. **Proof** is a command that checks the work. **You** is
a question to you.

| The card says               | What it means                                                    | Colour |
| --------------------------- | ---------------------------------------------------------------- | ------ |
| nothing                     | The step has not started                                         | Grey   |
| Stops for you, Needs you    | A question will wait for you there, or waits for you now         | Yellow |
| Working                     | An agent or a command is at work                                 | Blue   |
| Needs a fix, Failed         | The drawing has a mistake, or the step did not succeed           | Red    |
| Stopped, Finished, Answered | It was stopped, it is done, or you answered                      | Grey   |
| Taken over, From ...        | The result comes from your chat or the first path, not run again | Grey   |
| Passed                      | A command passed on exactly the files that are there now         | Green  |

Green means only that. A review is an opinion, so an approval is never green. A command that passed before the
last change is not green, and neither is one that changed existing files itself.

Click a card to see what happened. **Chat** shows the whole step, **Changes** shows the files and **Given**
shows what the agent was told. **Copy for debugging** makes a text to share. Read it before you share it.

## Answer a question

What waits for you is in **Needs you** on the drawing, and under **Waiting for you** in the sidebar. A
question has numbered answers: press the button or its number. **Send it back with a note** returns the work
to an earlier step. When an agent asks for a permission, press **Allow** or **Refuse**. When it asks in words,
press **Answer in the chat**.

What you say during a run, in a note, an answer or the chat of a step, is told to every agent that works after
it. It counts more than your goal.

## When a step waits or fails

With an arrow back, a failed check or review sends the work back by itself, up to its limit. Then it pauses.

| What happened                                   | What you can press                                              |
| ----------------------------------------------- | --------------------------------------------------------------- |
| **Stop**, a restart, or an agent did not finish | **Continue**, **Redo with a note** or **End the run**           |
| A check did not pass                            | **Redo with a note** or **Go on without this proof**            |
| A review still wants changes                    | **Redo with a note** or **Go on without this approval**         |
| A check's command could not run                 | Make it work on your computer, then **Run the check again**     |
| The command that gets the copy ready failed     | **Change the command** or **Try again**                         |
| An agent is signed out                          | **Sign in** (MiniMax: **Open the settings**), then **Continue** |
| A usage limit is reached                        | **Continue** after the time it names                            |

**Redo with a note** on a step that changes files first puts the files back to how they were before the step,
also what you changed there since. **End the run** keeps finished steps and their files.

## Try a second way

Open a finished step. **Redo this step** runs it again. **Branch from here** keeps it and runs what comes
after. Say what should be different, or leave it empty. When you redo an agent or a review, you can choose who
does it. The second path has a folder of its own, and the first one stays as it is. There is room for one
second path.

**Compare** puts both side by side: what each tried, each check, what is not proved, size, time and cost.
Press **Take this path** to merge one. With only one path, press **Merge into your folder**. You see the files
and what is not proved before anything changes. The changes are not committed. After a merge, the other path
can no longer be merged.

**A clash** happens when a file changed in your folder since the work started, and the path changed it too.
Then nothing in your folder is touched, and the app names the files. Put your own changes aside, for example
on a git branch, and take the path again. Or copy what you want by hand.

Files that git ignores, such as `.env` or `node_modules`, are not compared, and a merge does not bring them.

## The receipt

When a run is over, press **Receipt**. It says what was **Asked**, what was **Done**, what was **Proved** by a
command, what was **Not proved**, your **Decisions**, notes from the agents, and cost and time. Read **Not
proved** before you merge: it lists steps that did not finish and changes that no command checked. **Copy as
text** copies the receipt. An agent that reports no cost is named.

## Memory

A note is a short decision, finding or rejected idea about a project. Agents in that project are given the
notes that fit their work, whichever agent wrote them.

- Agents write notes when they finish a step. On the receipt, **Keep** or **Drop** them.
- Under an agent's answer in a chat, **Save to memory** keeps a marked part or the whole answer.
- **Memory**, at the top of a drawing, opens the page of the project. There you can **Add a note**,
  **Confirm**, **Change** or **Drop** one, and search.
- A note you have not confirmed is only a hint for the agents. A confirmed one counts like your own words.
- **May be out of date** means a file that the note is about changed or went away.
- A path does not get the notes of the other one. After a merge, notes of the path you did not take stay
  unused until you confirm them.
- **Turn off for agents** stops it: agents then get no notes and write none.

## Templates

A template is a drawing you can use again. It asks you for what is different each time. **Templates**, at the
top of a drawing, lists them. **New template** makes one from your description, from a drawing, from a file or
with your own agent. You can share it with the project as a file in the project's folder. Under **Drawing
rules** you write what every agent that draws in this project should follow.

## MiniMax and Gemini

- **MiniMax:** in **Settings**, **Providers**, choose **Add MiniMax** and paste your MiniMax key. It works
  through the program `claude`, which must be installed, with the MiniMax key and not your Claude login. A
  program in the project could read the key, so use MiniMax only in projects you trust.
- **Gemini:** it works through Google's Antigravity. [Set it up](../../docs/user/providers-antigravity.md)
  in the settings. In a drawing it is called Gemini. On a second path it gets the earlier chat as text.

## Telegram

Your own bot can write to you when a workflow needs you, failed or is done, and you answer with a button. Open
**Settings**, **Telegram**. Make a bot with `/newbot` at @BotFather, paste its key, press **Connect**, write
any message to your bot and **Allow** the number the page shows. Someone you allow can let an agent run a
command on your computer. It works only while the app runs.

## Close, restart and put away

- Closing the browser tab stops nothing. Ctrl+C in the terminal stops the app. In the Mac app, closing the
  window stops nothing and quitting stops the runs.
- After a start, open runs go on. Some pause and wait for **Continue**. An open question stays.
- A drawing that was still being drawn is not drawn again by itself. Press **Let it draw again**.
- To put finished work away, use the archive button on its row in the sidebar. **Unarchive** brings it back.
