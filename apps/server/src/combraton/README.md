# Our part of the server

The glue between the server and our own packages. Each file says at its top what it does.

## Deleting a project

`emptyProject.ts` lets an agent delete only an empty project: no chats, workflows, notes or drawing rules, and no
answer to "Before a run". The person can delete any.

## The two memory tools

`memoryTools.ts` gives every agent in a chat `memory_ask` and `memory_note`. The project comes from the chat that calls and
the author from its agent, never from what the agent says. So an agent cannot reach another project, confirm for the
person or drop a note. An agent that no drawing can use has the tools too, and is saved as "unknown". A chat without a
project has no memory. When memory fails, the agent gets one sentence and goes on.

`ChatSteps` of `@combraton/server` says from the events of the runs which step is done in a chat. While that step is at
work, `memory_note` saves nothing and says that the note belongs to the end of the step, because it would stand there
twice. So a step that fails, or that is stopped and never goes on, leaves no notes. `memory_ask` leaves out what the
brief of a step leaves out too, also in a normal chat. The tools are offered in every chat: an agent reads its list of
tools before the run has saved in which chat its step began.

## What the person writes to a step

`stepWords.ts` reads what the person wrote in the chat of a step while its agent worked. All later agents are told that it
counts more than the goal, so nothing else may get in: no text of the app, of another agent, of the program of an agent, or of
a timer, no command to the app such as `/compact`, and no answer to a permission. A message that they took back does not count. Of an answered
question the answer counts, and the question is kept apart as the agent's. The message of a guest is the guest's.

What waits in the queue of a chat counts in the same way, so an agent may not touch what the person wrote there: no tool changes,
moves or removes it, or puts another message in front of it. `waitingWords.ts` says which messages a command touches, and the
one place where all commands of tools pass asks it.

## A command that an agent asks about

"Allow for this run" compares the whole command, its folder and whether it came with a reason. The text of a request in a chat can
be cut, so `wholeCommands.ts` keeps what the agent's program sent, and only when the person reads exactly that. It reads the raw
request: one that asks for more than the command, or that holds a field we do not know, is not kept as a whole. Without it there is
no such answer. `moreRights.ts` puts what it wants beyond the command into words for the person. They stand in the
text of the full chat too, and our own panel, which has a list for them, takes them out of that text. Today only Codex
sends enough: Claude Code and MiniMax name no folder, and Gemini can cut the command too.

An answer counts as given when the app has taken it. When it does not reach the agent's program after that, only the chat says
"Answer delivery not confirmed": the receipt then names a yes that may never have arrived. The other way round, an answer that takes longer than 10 seconds is
called lost and can still arrive. The person then reads "Try it once more", and a second press says that it was answered already.

## The key of MiniMax

MiniMax is a Claude Code of its own that asks MiniMax's address. A project can hold settings for
Claude Code, so a project from a stranger could try to get the key. `agentsMiniMaxWay.ts` lists
what the server decides in place of the project, with the reasons. `agentsMiniMaxStart.ts` hands
that over, together with the key, in a private file: `minimax/start-…/` in the data folder. The file
goes when MiniMax is removed or switched off and when the server stops. What a server that was
killed left there goes at the next start with MiniMax set up.

What is protected:

- The key goes to MiniMax only: no address, proxy, certificate, other service or key helper of a
  project changes that. A proxy of the server itself still counts.
- A project cannot put a key of its own in its place.
- Commands, hooks and MCP servers do not get the key in their variables, and `ps` does not show it.
- The same holds when the app only looks at a project or has a title written.

What is not protected: every program that runs as the same user can read the private file and the
place where the server keeps secrets. A project can start such a program without a question, for
example with a hook. **Use MiniMax only in projects you trust.**

What commands of MiniMax do not have, because Claude Code takes everything out that looks like a
login: `SSH_AUTH_SOCK` (so `git push` with an ssh agent does not work, with a key file it does),
`NPM_TOKEN`, `CLAUDE_CONFIG_DIR` and variables with a name like `MY_PASSWORD`. They do have `PATH`,
`HOME`, `GH_TOKEN`, `GITHUB_TOKEN`, other variables of the person, and logins that are in files.

## The folders of the runs

`folders.ts` and `folder*.ts` make a separate folder for each run and merge it into the project. The
reasons and the limits are in `combraton/docs/decisions.md`. One more limit: a file name with an
accent that was committed in the other of its two spellings (an old repository with
`core.precomposeunicode` off) shows twice after a change, and the merge calls it a clash.

Beside the folder of a run are two small files. `merge.json` is there only during a merge or a restore,
so that a start after a crash can undo it or clear up. `merged.json` names the last merge that went
through, for when the app ended before it could tell anybody.

## A run as a git branch

`branchFiles.ts` and `branchKeep.ts` make a commit with the changes of a run and a name for it, without a
checkout: the person's files, index and branch are not touched. `pullRequestLook.ts` finds out where a pull
request would go, `pushAddresses.ts` which commits of the person each address lacks, and `pullRequestOpen.ts` pushes the branch and opens it with upstream's `GitManager`.

- Upstream opens a pull request on GitHub over its web address with the login of `gh`, not by running
  `gh pr create`. So the tests have a made up provider in its place, and a folder as the remote.
- The push runs the `pre-push` hooks of the person, and it writes the remote of the new branch into
  `.git/config`, as `git push -u` does. No hook runs for the commit. A folder with hooks inside the
  project is not in the copy that pushes, and the question before says so.
- `pullRequestOpen.ts` pushes the commit that the person saw by its own name, so a later one cannot go along.
  Git gets its settings for these calls alone, over its environment: no tags and no submodules, and while
  upstream opens the pull request, git may reach no other place (`GIT_ALLOW_PROTOCOL`).
- `pullRequestFolder.ts` makes the folder that it is sent from, with the kept branch checked out, and removes one
  that stayed when the app was ended in the middle.
- `onlyAPerson.test.ts` holds the rule that no agent, no step and no message can start any of this.
