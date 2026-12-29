# Our part of the server

The glue between the server and our own packages. Each file says at its top what it does.

## Deleting a project

`emptyProject.ts` lets an agent delete only an empty project: no chats, workflows, notes or drawing rules, and no
answer to "Before a run". The person can delete any.

## An agent ends with the server

`agentWatcher.ts` starts a small shell beside each agent. It stops the agent when the server is killed or crashes, because the
step begins anew in the same folder after the next start. Claude Code, Codex and Gemini use the same script. When a Codex or
Gemini agent ends in any other way, the server writes one line and the watcher goes at once. For Claude Code the server stops
the rest of the group itself.

On macOS nothing else stops the agent then. On Linux the helper that starts the programs of the server (`ProcessLauncher.ts`)
stops them for good at once. There the watcher is the second guard, for when the helper did not start or was killed too.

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

## The chat about a workflow

A person can ask about a whole piece of work in one chat. Its agent reads what other agents wrote, and that can try to give it
orders. So nothing hangs on what it wants: **it has nothing that changes a drawing, a run or a file.** The app knows such a chat
by its id alone (`workflowChatIds.ts`), and each of these places asks for itself:

- `workflowTools.ts`: our server gives it six tools that read its own work, one that saves a proposal, and nothing else. No other
  chat has them. A new tool is hidden there until it is added on purpose, to `workflowTools` and to the list in `workflowGateTestkit.ts`.
- `onlyAPerson.ts`: applying, taking back and dismissing a proposal are calls for a person. No tool leads there and no program's
  key does, and `onlyAPersonCode.test.ts` turns red when another file of the server gets a way to them.
- `workflowLock.ts`: it works in a copy of the project, reads only, and asks for nothing, whatever mode the chat is set to. Only
  programs for which that was looked at may answer: Claude Code (also with MiniMax) and Codex. Gemini is out until it was tried.
- Claude Code gets `Read`, `Glob` and `Grep`, no hooks, and of the person's launch arguments only the variables in the settings.
- Codex gets no commands, because a saved rule of the person lets one run outside the sandbox. So it reads the files
  of its copy with `workflow_file` (`workflow-file.ts` in `combraton/server`), one at a time.
  It has no other agents, plugins, hooks, web or servers of the person. A server that cannot be switched off
  ends in a refusal (`codexServersGoOff`).
- `workflowChatWriters.ts`: no agent of another chat writes into it, stops it or changes it, and none changes, starts or deletes a
  timer that the person made for it. `McpToolAccess.writesThreads` and the tools for timers ask there.
- `ProviderSessionManager` gives it no server of the person's, no browser and no device.
- `workflowChats.ts` begins the chat, writes in it and reads it. It refuses a request that comes all the same.

## What the person writes to a step

`stepQuestion.ts` says which question of an agent can be answered outside of its chat, and answers it there.
`stepWords.ts` reads what the person wrote in the chat of a step while its agent worked. All later agents are told that it
counts more than the goal, so nothing else may get in: no text of the app, of another agent, of the program of an agent, or of
a timer, no command to the app such as `/compact`, and no answer to a permission. A message that they took back does not count. Of an answered
question the answer counts, and the question is kept apart as the agent's. The message of a guest is the guest's.

What waits in the queue of a chat counts in the same way, so an agent may not touch what the person wrote there: no tool changes,
moves or removes it, or puts another message in front of it. `waitingWords.ts` says which messages a command touches, and the
one place where all commands of tools pass asks it. In our chats the tool for the queue changes nothing at all.

## A command that an agent asks about

"Allow for this run" compares the whole command, its folder and whether it came with a reason. The text of a request in a chat can
be cut, so `wholeCommands.ts` keeps what the agent's program sent, and only when the person reads exactly that. It reads the raw
request: one that asks for more than the command, or that holds a field we do not know, is not kept as a whole. Without it there is
no such answer. `moreRights.ts` puts what it wants beyond the command into words for the person. They stand in the
text of the full chat too, and our own panel, which has a list for them, takes them out of that text. Today only Codex
and Claude Code send enough: MiniMax names no folder, and Gemini can cut the command too.

Claude Code asks without a folder. `claudeCommands.ts` has a `PreToolUse` hook, which comes before the question with the same id of
the tool, and its `cwd` follows a `cd` of the agent. The hook only keeps that folder. What the model says about its command and how
long it may take do not count. The command of Claude Code is kept as a whole only when all of this is true:

- Claude Code really runs in the mode "default", in which it asks for every command. Our runs ask for the mode "auto". There it asks
  only for what its own checker or a rule stopped, and no answer from before may count for that.
- It gives exactly the reason "This command requires approval" of the kind "other", or no reason and no kind but a place
  (`blockedPath`). The person does not see that reason, because it says nothing. For `a && b` the kind is "subcommandResults", and a
  rule of the person that stopped one part is not named, so that is asked each time.
- The place lies in the folder that the app gave to the chat, links followed. A link that leads to nothing counts as outside.
  Claude Code names only one place, so a command can still touch others: the person has read the whole command.
- Its folder is known, it has the sandbox, does not go on in the background and comes from no helper of the agent (nobody has tried
  what folder its hook names).
- No other field says anything. A field that we do not know means that the person is asked each time.

The tests have the real questions of Claude Code, so that a list which lets nothing through fails. When the SDK passes a new field
to `canUseTool`, look at the lists here: its types do not name all that it passes.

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

`folderCompare.ts` compares two saved points, or one with the files as they are now, for the list of changed files. It works with an
index of its own, so it never gets in the way of an agent that uses git there.

To look at the files as they are now, git writes each changed one down. `folderLooks.ts` puts that into a folder of its own in the
repository of the run, `combraton-look-` and six letters, and keeps there only what the newest look needs: one copy of each changed file,
however often it grows. The next look takes away what an app that broke down left there, and nothing with another name. The points
that a step saves are never written there.

## Showing a file in an editor

`programs.ts` hands a place to upstream's `ExternalLauncher`. `@combraton/server` has checked the place before. It always hands over a position, also
an empty one, because without it a file name that ends in `:12` is taken for a line. In the Finder a file or folder is only pointed at (`open -R`): without that,
macOS would start a folder whose name ends in `.app`. Only a person may ask for it, see `onlyAPerson.ts`.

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
  that stayed when the app was ended in the middle. Until the app looks at a branch of that project again, git
  refuses `git switch` to that branch there.
- A `pre-push` hook that makes a commit moves the person's own branch. That commit is not sent, and when they are on
  the branch, `git status` shows the files of that commit as changed.
- `onlyAPerson.test.ts` and `onlyAPersonCode.test.ts` hold the rule that no tool of an agent, no step and no message starts any of this.

## Only a person

`onlyAPerson.ts` is the one list of who may make each of our calls. `RpcAuthorization` asks it on every call of the
socket. **A new call needs a line there.** `isOfAPerson` in `auth/EnvironmentAuth.ts` says which sessions are a
person's. What a program made, and everything made from it, never is: a code and a link carry who made them, and
`linkOfAProgram.test.ts` goes that way over two steps. `noKeyInside.ts` stops the commands that give out a key when this server is one of their parents.

In our chats (`isOurChat`) a program may send only the few commands that stand in that file. A new kind of chat needs its
name in `stepChats.ts`, beside `namesOf`, and a new call that writes into a chat needs a line in `callsIntoAChat`.

Upstream's own call for editors, `shell.openInEditor`, takes any path, so it is a person's too. A key that may use terminals can
still start a program there.

This stops the plain ways, it is no wall: every program that runs as the same user can read the server's files and
sign a session itself, or leave its parents and ask again.
