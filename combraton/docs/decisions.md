# Decisions

## 22 December 2026: we build on T3 Code v0.1.17

T3 Code is an MIT licensed app that already runs coding agents: the chat, the agent providers, the web and desktop apps. Building on it lets our work go into what is new in Combraton instead of into rebuilding all of that. v0.1.17 is the release we start from.

## 22 December 2026: we import T3 Code without `.repos`

`.repos` holds copies of other projects that T3 keeps as reading material. The server and web app build without it, and in v0.1.17 it is almost half of the size and over two thirds of the files of the checked out tree. Each T3 release is one commit on the `upstream` branch, without that folder.

## 22 December 2026: Combraton no longer waits for PIO and CBR

The old rule said that building Combraton starts only after PIO and CBR are released. That rule is replaced: we build Combraton now. The old plan is kept in `combraton/docs/archive/`.

## 22 December 2026: our checks read code with the TypeScript 6 parser

`combraton/scripts` depends on `typescript-legacy` (TypeScript 6 under another name), which T3's own scripts already use, and on `vite-plus`, T3's test runner. TypeScript 7 no longer offers the parser to programs, and reading imports and comments from a real syntax tree is safer than searching the text.

## 22 December 2026: Combraton stays out of the way of a T3 Code on the same computer

A person may run both. So our data is in `~/.combraton`, we never read `T3CODE_HOME` and refuse any path into `~/.t3` that a flag or a setting gives us (`packages/shared/src/t3DataFolder.ts` decides; the npm launcher holds a copy), and the port (4773), the background service and the sign in cookie have our own names. A saved setting is never changed: an agent whose home folder is inside `.t3` shows that reason and is not started, and we read nothing from that folder. A terminal keeps the person's own variables, also one that leads into `~/.t3`: this is meant, because what they type there is their own command.

Tailscale Serve uses port 8443, because T3 Code uses 443. One thing is still shared: the AppArmor profile that `sudo combraton browser setup` writes keeps T3's file name, because two profiles under two names would claim the same program.

## 23 December 2026: Combraton contacts no server of the T3 team

T3 Code sends usage reports, looks for its updates, takes feedback and offers accounts on its own servers and pages. None of that is ours, so it is switched off where it starts: the analytics layer sends nothing, the install, update, feedback and triage commands are not offered, and T3 Connect is refused by a policy layer of ours (`apps/server/src/combraton/noConnect.ts`). Code of T3 that nothing can reach stays, so their releases stay easy to bring in. `combraton/scripts/check-hosts.ts` fails a build that holds one of their addresses. Builds use the local build cache only.

The list of models is still a file on GitHub, now in our repository. While the app is not on the `main` branch there, the file is not found and the copy inside the build is used.

We have no releases, so Combraton installs nothing on another computer.

## 23 December 2026: our own rules, two skills, and notes on T3's pages

`AGENTS.md`, the root documents and the skills in `.agents/skills/` describe Combraton. We keep two skills, to run the app and to take a T3 release. T3's five skills are removed: they served the T3 team, the phone apps or a data folder that is not ours. T3's pages in `docs/` stay, so that updates stay easy. A note at the top of their index and of the pages that would mislead says what differs.

## 24 December 2026: T3's name is gone from the code too, and T3's releases get our name before a merge

The first way, a build plugin that changed the name while the app was bundled, hid T3's name on screen but not in the code, and a development server still showed it. Now `combraton/upstream/` gives a release our name with fixed rules: paths, packages, variables, texts and translations. We merge that, so the name itself never clashes. On a trial with T3's preview of 0.1.18 on 24 December, 49 files clashed, and a release without our name gave 1,189. By 25 December all of our own changes make it 114, 22 of them translations.

- T3's own addresses become `*.combraton.invalid`, which can never exist, so nothing of ours can call them by accident.
- Our tools for OpenCode have the short names `cmbr-…` and `cmbu-…`. OpenCode allows 64 letters, and a common word would refuse a person's own server.
- A name of T3 stays only where the rules say why, for example in the licence, in the names of speech libraries that T3 built, and where we keep out of `~/.t3`.
- `pnpm combraton:check` finds T3's name with the same rules, so a release or a change of ours cannot bring it back.
- Policies of an administrator are read from Combraton's own places. What T3 Code is forbidden is not forbidden here any more.
- Chats made before this change have the old names inside. They open, and going back to their saved points works, but old quotes and calls of our own tools show in their raw form, and the cleanup does not find old saved points. A worktree from before forgets which branch it was cut from. Settings that the browser keeps start new. We do not change old data with a script: the chats open without it, and rewriting a person's data is the larger risk.

The name also goes to providers that ask who is calling. Codex is told the client is Combraton, not T3 Code, which may change the models it offers.

## 24 December 2026: our own database lies beside the one of the app

`combraton.sqlite` is in the same folder as the app's own database, and not one folder higher. It names projects and chats of that database, and a development server has both apart from the real ones. Each of our packages counts its changes to the tables in its own list, so two packages never want the same number.

Our packages use Effect and its test tools, in the versions that the app has already. No new outside package came in.

## 24 December 2026: the folder of a run is a small repository of its own, not a git worktree

An agent must not be able to push from a run's folder, while the person's folder keeps working as before. In a git worktree that needs a setting only for this worktree, and git allows such settings only after a line in the person's own `.git/config`. So a run gets its own repository (`apps/server/src/combraton/folderRepository.ts`). It borrows the objects of the person's repository, so nothing large is copied. It has no remote, and its own settings.

- **Pushing is off twice.** A setting sends every push to an address that no program knows, also with `--force`, `--no-verify` or a full address. A `pre-push` hook refuses where something is more exact than that setting: a `pushInsteadOf` rule in the person's global git settings, or a remote with a push address of its own (`git remote set-url --push`). There, `--no-verify` or a tool that sets its own `core.hooksPath` lets the push out. An agent can also edit these settings or work in another folder. This guards against a mistake, not against an attack.
- **What we write into the person's repository:** one name per run, `refs/combraton/runs/<run>`. It keeps git from cleaning up commits that the run borrows. It goes away with the run's folder. Their files, index, branches, stashes and settings stay as they are.
- **Nobody finds a commit of ours.** A folder that starts from a saved point stands on the last commit that the person or an agent made. Everything after it shows as not committed. Our own commits, for the start of the run and the saved points, are on no branch.
- **The start of the run** is a commit in the run's repository, so a restart of the server does not lose it. A second path copies it from the first.
- **A merge never writes over a file.** It compares only the files that the run changed, and makes the new ones first, in a hidden folder `.combraton-*` inside the project. Then it takes one file after the other: the old one moves to that hidden folder, is compared with what the last check saw, and the new one gets the free place only if nothing is there. If the person saved something meanwhile, all steps are undone and the answer names the file. An old file that cannot go back stays in the hidden folder, and the message says where.
- **A merge changes nothing that the list before it did not show.** Not another file, not another part of a file, not a later state. So the list has a name for exactly the files it compared, and a merge gets this name back. When the files of the run are others by then, nothing is written, and the person looks again. When a filter of git leaves out a part of a file, as the results in a notebook, the list cannot show that part. If a merge would replace such a file, it is a clash. Other line ends alone are none. The settings of git in the project decide how a merged file looks on the disk, and never those of the run's folder, because an agent can change them. Some rare files always end as such a clash: one with `ident` whose `$Id$` is not filled in, and some in UTF-16 (the little endian mark with `working-tree-encoding=UTF-16`, or `eol=crlf` with other line ends on the disk). A file over 2 GB, or one over 512 MB that differs from its start, is too large to merge.
- **A point that a chat made in the folder of a run is refused.** The app leaves ignored files out of its points, so a file of the person could look as if the run had removed it. Points of a chat in the person's own folder work.
- **A merge that is cut off is undone.** Before the first change, `merge.json` beside the run's folder says what will happen. A server that starts, and the next merge, undo from that note what is not done. Two servers on one data folder are not supported.
- **Copied files stay out of everything.** The names of the ignored files that a person allowed to be copied are kept in the run's repository. No change, point, second path or merge has them, also when an agent changes `.gitignore` or adds them by force. When the start of a run or an older point still has such a file, it never counts as removed. When an agent commits it, it stays in that commit of the run.
- **A file that git ignores only since the run began is not removed.** A run starts with the person's files that are in no commit. When an agent adds one to `.gitignore`, git no longer shows it, and a merge would delete it. So a point keeps such a file.
- **A restore does not wait for quiet.** A server that an agent left running may write all the time. So in the folder of a run a newer file is replaced too, and a second point keeps it as it was right before. What a program writes in the moment between taking the old file away and putting the other one there is lost.
- **A submodule is there to read and to run, and is no part of the work.** Git keeps only its commit and none of its files. So a run gets a copy of them as the person has them, also those in no commit and those of a submodule inside, but no ignored file and no `.git`. No change, point, second path or merge has them, as with copied files, and a second path gets the person's files anew. The run remembers the sums of the copies. When something is different later, the merge window, the comparison and the receipt name the submodule. The brief says that nobody gets such a change back. A submodule that is not checked out stays an empty folder. The command that prepares a run may fetch it there, but `git submodule update` skips one that was copied, because it would stop there or write over the person's changes. In one that it fetched, also inside another, pushing is off as in the run itself. New files that the submodule itself ignores, such as the output of a build, are not named. A merge never puts a new file into a repository inside the project.
- **Large files of Git LFS stay whole.** Git LFS writes each file that it reads, and a setting, into the repository that it runs in. Wherever our own git calls look at the person's files, it runs in the repository of the run, so their `.git` gets nothing, also not in a merge. The run finds their large files over the borrowed objects, and a second path gets a copy of those that the first one made. A project can tell Git LFS to leave files out of downloads (`fetchexclude`). A run and a merge do not follow that, so that a file which is on this computer comes whole. One that the person never downloaded is the same small text in the run, because nothing in a run downloads large files: Git LFS has no address and no program for it there. An agent that calls `git lfs pull` for one gets an error, and so does the command that prepares a run. A merge writes only whole files. Before it changes anything, it looks at the new files themselves, whatever the settings say, and where one is only a small text, nothing is changed. That also holds when an agent took the file out of Git LFS (`git lfs untrack`): a small text comes only when nobody here has its large file and it replaces no whole file, as in the tests of a tool that reads such texts. A restore or a second path stops too when a large file of the point is gone, for example after an agent's `git lfs prune`. When `git-lfs` is missing or not set up, a project with such files is refused before a run starts, also when the person has only the small texts. A project is also refused when the person chose another place for the large files (`lfs.storage`), because an agent's `git lfs prune` could remove the only copy of their work there. The large files in a run are copies. When an agent itself checks out another commit, Git LFS may still make a hard link to a file of the person, and a program that writes into `.git/lfs` of the run, or `chmod -R`, would change that one too. Such a link lasts only until the next step starts, because saving the run's files puts a copy in its place. `git lfs fsck` looks only at the run's own files, so it can miss one that only the person has. The list before a merge shows the small texts, because git compares only those.
- **Another repository inside the project that is no submodule is refused**, unless git ignores it, because a run would miss its files silently. When an agent makes one in the run's folder, saving, restoring and merging are refused until its `.git` is gone. A sparse checkout of a clone with a filter (`--filter=blob:none`) is refused too, because git has not downloaded all its files. In a clone with only the filter a run works, but git cannot show old versions of files there, as in `git log -p`.
- Upstream's cleanup of old worktrees leaves these folders alone, because they are no worktrees. We remove them ourselves. A run's folder is three levels below the app's folder for worktrees, `combraton-runs/<run>/files`: for a chat whose folder of two levels is gone, upstream makes a real worktree there, and an agent could push from it.

## 25 December 2026: only the person removes the folder of a run

Every run keeps its folder, and with a big project that fills a disk. The app cleans up some things by rules and days. We do not: a folder can hold work that is nowhere else, and no rule can know that.

- **It stands in Settings, Maintenance, under the app's own cleanup.** A person looks there when the disk is full, and it shows the work of all projects together. In the menu of a piece of work they would have to open one after the other.
- **Only work that is in the person's folder is ticked at first.** A merged run whose files were changed afterwards is not, and neither is one with a stash, a left branch or a worktree that nobody else has. The same is true for a run that changed something in a git submodule, or left a commit or a stash in one that was fetched: that is in no merge. Its receipt still names the submodule after the folder is gone.
- **What a run changed is kept as text.** So the comparison and the changes of a step can still be read. Going on needs the files, so redo, branch, merge and writing in the chat are off.
- **The folder gets another name before it is deleted.** Deleting takes a while and can fail in the middle. Half a folder looks like a run that removed the other half, and a merge would do that to the person's files.

## 25 December 2026: a run as a branch and as a pull request

The design has both buttons on the receipt. They write into the person's repository, and the second is the first thing of ours that sends work off this computer.

- **Only a person can start them, after a question that says what goes where.** They are calls of the page. No tool of an agent, no step of a drawing and no message in Telegram has a way to them, and a test reads our code for it. How far that holds is under 28 December. An agent that wants a pull request can say so in its answer.
- **The branch holds what the run changed, and not what the person had not committed.** A run starts from their files as they are, so its files hold such lines too. We take them out where git can. Where it cannot, the question names the file, and the pull request waits for a tick, because those lines would leave the computer. When a part of the run fits nowhere without them, nothing is made: a branch that silently lacks a part would be worse.
- **It is one commit on the commit that the run started from**, by the person's own name in git. The points of the run are no history that somebody wants to read. No hook of the project runs for it, because the person did not commit in their folder.
- **A branch is found again by what is in it.** So a second click makes none twice, and we store nothing that could be wrong after the person renames or deletes it.
- **The description is written part by part, not taken from the page.** The receipt names chats, notes and folders of this computer. A part that is added to the receipt later stays out until somebody decides that others may read it. The person reads the text before it goes and can change it. The app also warns when the words or the changed files seem to hold a path or a key. That is a help and no promise.
- **The question never says less than what leaves.** What git remembers of a remote can be old: somebody may have taken a commit with a password out of it since. So the app asks every address that the branch is pushed to. When a branch there has moved on, its new commits are brought into a folder that is thrown away, and nothing in the person's repository changes. A partial clone is the exception: there git itself fetches a pack into the project when it is asked for a commit that it lacks. When that fails, commits that only the old memory vouches for are listed as "may go along too". The push takes no tags and no commits of a submodule with it, whatever the settings of the person say.
- **The push names the commit, not the branch.** The person or an agent can put a commit on the kept branch in the seconds after the yes. We push `<commit>:refs/heads/<branch>`, with the commit that the question was about. Upstream opens a pull request only for a branch that is checked out, and pushes that branch when it is ahead. So a folder of the app has the kept branch checked out for these seconds, also when the person is on it, and while upstream works git may reach no other place. When the branch moved before the push, nothing is sent. When it moved after, the seen commit is there, no pull request is opened, and the answer says so.
- **The app makes no branch of its own in a project, not even for a moment.** One did stay after a crash, and the app then took it for the kept one. A folder of ours that stayed is removed before the next look and the next send, because git does not let the person go to a branch that another folder has.
- **No promise about uncommitted lines.** A line of the person is found in the files of the run also with other spaces around it, and from three letters on. A shorter one two people write by chance. A changed copy cannot be found, and the question says so.
- **A work that grew from a chat has its title under "Asked"**, and its branch is named after it. Its goal holds what was said in the chat, and a pull request can be public. The drawing of a normal chat and its first card are called like the chat. That name is hidden like every name of a chat, so such a pull request is called "Change 2 files" until the person writes something better. The line of that card is what was said in the chat, so it is left out.
- **What a chat changed before the run is not in the branch.** Nobody can tell its lines from those of the person, so they count as changes that are not committed, and the questions say so. When the run itself changed nothing, there is no branch.
- **The commit is not signed**, because signing can ask for a password or a key. The question says so when the person's settings ask for signatures.
- **Words of agents are data there too.** In the description, a word that would call somebody, close an issue or load a picture stands in code.
- **We open it with upstream's code and the login that is there already**, and ask for no login of our own. The `pre-push` hooks of the person run. The new branch gets a remote in `.git/config`, as with `git push -u`.
- **When the project names another place for its pull requests** (`GH_REPO` or `gh repo set-default`), we refuse. Upstream would send the branch to one place and open the request in the other.
- **"Branch from a step" has no choice of an agent**, though the design draws one. The person can choose another agent only for a step that is redone, and that is in the panel of the step.

## 26 December 2026: a card says what its agent does at this moment

- **From the lines of the chat, in the words of the log.** "Editing login.ts" is made from the same item as the line "Edited login.ts" in the chat, and a command is cleaned with the same code. The server passes the words on, because who looks at the drawing has no chat open. For that `apps/server` depends on `@combraton-base/client-runtime` too: the code that takes a command out of its shell stands there. It is a package of this repository, and the build bundles it.
- **Nothing is claimed for longer than it is true.** After its last action an agent often thinks for minutes. So the words of an action that ended go away after five seconds, and the card says "Working" again. Whatever else goes on in the chat does not make that time longer. An action without words, such as a tool that we do not know, says nothing, and neither does one that the person refused or that could not start. When a chat cannot be read, the words go too. It is tried again after five seconds, then less and less often, up to a minute.
- **A check speaks only for the work that it tested.** A card says "Its check passed" or "Its check failed" when that check ended after this round of the work was done. While repaired work waits for its check again, the card says its result. So does a card that two paths share, because each path has its own check.
- **At most one change a second for each run.** The first one comes at once, and the newest is always told. Nothing of it is saved. Telegram does not look at a work again for it, and a screen reader hears only that the step works.

## 26 December 2026: the page of a project, and the page of all projects

The design draws both. Some of what it shows, the app does not know.

- **No sentence about a project.** Nobody wrote one, and a guessed one would be wrong somewhere. Its folder stands there.
- **"Gave it a finding" comes from the packs that steps were really given**, and only for work that is not over. A note has no short topic as in the design, so its own first words stand there. A note that the step got only as words of the person is quoted as "your words". The line stays while the work was sent back and waits.
- **Green means that every check of the drawing passed.** When the person went on without one, a ring stands there, and "1 of 2 checks passed". Work that ended without any has a ring too. It says "tests passed" only where the name or the command of every check speaks of tests, else "check passed".
- **The line of a result is what the last agent said that changed files**, or the last that read when none could change any. Without one, only the day stands there.
- **One call for a project, no watching.** The rows that the page has anyway say when to ask again. It also asks when the person comes back to the window, because no row says that a file of a run was changed. A merge now counts as a change of the row, so the card says it at once.
- **The name of the project above a chat leads to its page.** It opened a new chat before. That is still one press away in the sidebar, on the key O and in the command window. A chat without a project keeps it as it was.
- **The way out of a drawing is one press of "-" too many.** Only the key or the button, pressed anew. With the wheel, a pinch or a key held down, people would leave by mistake.

## 28 December 2026: the drawing of a run can change while it runs

Until now a run kept the drawing that it began with, and "finished" was the last word.

- **What has begun can never be changed, what has not begun can.** An agent has worked by a step that has begun, others have read its result, and the receipt speaks of it. To change it would make the record say what never happened. This holds from the moment that the start is announced, also when the agent then could not start. The price: the agent of such a step cannot be switched there, only on a second path.
- **A change is a saved event with the whole new drawing**, the words of the person and who proposed it. No older event is touched. The whole drawing and not the difference, because a difference needs code that understands it for as long as the run exists.
- **The person changes the drawing that they looked at.** A change names it by its number, and is refused when another one came first. Two changes are never put together by guessing.
- **What a move decided counts only while that drawing holds.** A move reads, decides and then works, and that can take minutes. So the log checks at the moment of saving. How a step ended or failed is saved in any case. Else a command would run a second time by itself, only because the person changed something else.
- **Only new problems keep a drawing out.** The answers of the person were filled into it before the run and can hold what a drawing may not. They could not change anything at all if that counted.
- **Going on after the end is the same run**, with its folder, its log and its receipt, which is made anew at the next end. For the engine it is a new part with its own key, because an engine never opens again what came to its end. The code that the engine replays did not change, so runs of 0.1.0 go on as before.
- **What was allowed for a run ends with it.** Who goes on days later is asked once more.
- **A run that others left behind does not go on**: one with a newer run beside it, or whose other path is in the person's folder. Agents would be paid for work that nobody sees or that can never be merged.
- **After "End the run" nothing goes on.** The person gave it up, and its agents were stopped wherever they were.

## 28 December 2026: only a person decides, and how far that holds

A shell of an agent could run `combraton auth session issue`, and with that key it could merge its own run. A test did it on a real server.

- **It stops the plain ways, it is no wall.** Agents run as the same user of the computer as the server. A program that wants to can read the server's own files, with the database and the secret that signs sessions, or start itself again outside of its parents, and then ask for a key like a person. No text of ours may promise more.
- **One list says who may make each call:** `apps/server/src/combraton/onlyAPerson.ts`. The server looks there on every call of its socket, the only way to our calls. A new call must be put there by hand, else the types and a test fail.
- **A person is known by how the session began:** with a pairing link, the link of the server's start, the desktop app, Connect, or the token of a development server. All others are programs, also those that nobody thought of. A device that is paired through a linked computer is a person's only when a person asked for it there. So nobody who is signed in today has to do it again, and old sessions need no new field.
- **A key of `auth session issue` keeps its other rights**, because scripts use them. It can start work and stop it. It cannot let a run go on or begin a second path, because both can go past a check that failed, and their note is told to the agents as words of the person. An allowed Telegram account is the person, so Continue works there. A device that it pairs over HTTP is a program too, and `--subject` takes no name that stands for a person.
- **The chat of a step has doors of the app too**: a message there counts as the person's, a box answers its question, and a switch gives its agent all rights. So the rule is turned round for our chats. A program may stop the work there and mark a chat as read, and every other command is a person's, also one that upstream adds later. The same holds for the other calls that write into a chat, and the tools with which agents answer questions or change what waits refuse our chats. `isOurChat` knows them by their names, and the names are made beside it. In a normal chat a key can still write, answer and say yes.
- **What an agent reads as the person's own words is a person's to change**: the rules for drawings, a change in words, and the drawing itself, because its filled blanks count as such words. `createWork` stays open, or a script could start nothing. So the goal of work that a program began is read as the person's too.
- **What a program made, and everything made from it, never counts as a person, over any number of steps.** A code says who made it, and whoever signs in with it gets that. A link signs in with a normal code too, so its token says when a program made the code (`prg` in `SessionStore.ts`), and each device that pairs over such a link is a program's. A link from before this rule says nothing and counts as a person's. Revoke it if in doubt.
- **A program gets no code for a link between computers**, neither from the settings' route, nor from a linked computer, nor by saying yes to one that waits. With such a link it could pair a device that counts as a person. A computer that asks a linked one for a pairing says when a program asked (`byProgram`), and the device is a program's there too. A phone that a person pairs through their linked computer keeps its buttons. A computer with an older version says nothing, and is taken for a person.
- **The three commands look at the parents of their process**, up to the server that runs on this data folder. A name in the environment would be gone with one `env -u`. A terminal beside the server is not below it, so a person there gets a key. The terminal inside the app is below it and gets none: a program with the right to use terminals can type into it. The person has Settings, Sharing & access. When the parents cannot be read, there is no key.
- **Commands of checks and the terminal inside the app never had `COMBRATON_HOME`. Agents keep it.** Without it, `combraton workflow` in the chat of an app with another data folder would work on `~/.combraton`, which belongs to another app. Knowing the folder is no longer enough for a key.
- **Only the server of the asked data folder counts.** A program below one app can still get a key for another app of the same person that runs on another folder, because that server is not above it.

## 28 December 2026: what nobody checked, and what came out

- **An approval says when not everything was checked, before anything else.** Each agent hands in what it could not look at. Nothing is guessed from its other words, so a run from before says what it said then.
- **It moves nothing.** A review that approves with something open still approves. To send work back for what nobody can look at would go round until the limit.
- **The result of a run has a call of its own, `runResult`.** In the receipt, the last answer and paths of this computer would go to Telegram and into a pull request with the next change of either.
- **The result is what the agent says that stands last along the arrows**, also when it only read: a step stands last for its answer. Before, one that changed files always won, and a summary at the end was lost. That still decides between agents that ran beside each other.
- **The app looks at a file outside, and touches nothing.** Whether it is there, its size and its time are read when somebody asks. A path to another computer is not even asked for, because Windows signs in there with the person's name.
- **What an agent said goes to Telegram without paths of this computer**, by the same patterns as a pull request. A question and a permission keep theirs: nobody can answer without them.
- **`@combraton/server` depends on `@combraton-base/shared`** for the home folder and for telling such a path. It is no new package: the tests of the server had it before.

## 29 December 2026: the model and the effort of a step

- **The page names only what is sent.** What the agent got is saved with the start of its step (`worksWith`), read from the turn itself: the settings can be others a minute later. Before the start, the server and the page ask the same function, `worksWithOf`. Old runs name only the agent, because a guess from the drawing was wrong wherever an effort had been left out.
- **A dearer family is never the usual one.** An older Claude Code does not know the newest Opus. It then works with the newest Opus that it knows, and without one with the newest Sonnet. Before, the first model of the list counted, and that was Fable. In the list Fable stands behind Opus now for the same reason: a new chat takes the first one.
- **"The usual one" has a level only where the app knows it.** For Claude and Codex the app always sends a level, so that one is shown. For MiniMax it sends none, and what then counts is the choice of Claude Code and of MiniMax's server, which differ. So nothing stands there. For Gemini it is the level that its own program reports.
- **MiniMax and DeepSeek have the levels that their own pages name**, with the page and the day in `agentsMiniMax.ts`. The app cannot ask them.
- **An older app loses the effort.** The effort is a new field of a step. An app from before it opens the drawing and runs it with the usual effort, but drops the field, and the next save there writes the drawing without it. A file for others leaves it out from the start, because an older app refuses such a file as a whole. Making old apps refuse our own drawings too would be the greater harm.
- **The default of an agent counts for steps, and for a new chat only when there is no general default.** In a chat a person never picks an agent alone, they always pick a model, so there is nothing to put a default in. When they pick the model of that default, its effort comes along.
- **Ultracode is named like "fast", and only a default can switch it on.** It lets one agent start many others, so a step can cost many times more. It comes along when a step takes the person's default model without naming it. A step that names its model gets only the effort of that default. The settings say so below the agent while it is on. An old app saved it as an effort, which means Extra High with Ultracode.
- **When another model did the work, that one is named.** An organization may not allow the newest model yet, or it was too busy, and Claude Code then takes another. Its answers say which. That is known only at the end of a step (`workedWith`), so while it works the card still names the model that was asked for.
- **A list never turns a level into another one.** Sonnet 4.6 with "Max" was started with high, and Opus 4.5 offered a "Max" that it does not have. A test compares each level that we offer with Anthropic's page, and with what Claude Code is started with.

## 29 December 2026: the chat about a workflow

- **It is safe because of what its agent does not have, not because of what it is told.** The agent reads what other agents wrote, and a text can try to give it orders. So it gets five tools that read its own work, one that saves a proposal, and no other tool of ours, and its program can write nowhere. Texts of others are marked as such too, but nothing hangs on that.
- **A list in a test names all that it has.** It goes through every tool of the server. A tool that is added later is hidden in this chat, and one that is added to it turns the test red until somebody decides.
- **The lock does not look at the mode of the chat.** A person can switch any chat to full access, and in this one that changes nothing. A change to a workflow is proposed there and applied by a button.
- **Only Claude Code, Codex and MiniMax answer.** What another program does with "read only, and ask for nothing", nobody has looked at. Gemini is out until somebody has tried it: its program asks before each thing, and nothing but our "no" would hold it.
- **Claude Code reads files, Codex only our tools.** Claude Code has `Read`, `Glob` and `Grep`, and none that writes. The sandbox of Codex is no wall: a command that the person allowed for ever, in a rule of their own, runs outside of it, also when the chat only reads. So Codex gets no commands here, and with them it loses the files. Its tool for patches cannot be taken away, but the sandbox refuses every patch. It also gets no other agents, plugins, hooks or web.
- **Hooks of the person do not run in it.** They are commands too. Of the settings in the launch arguments of Claude Code only the variables count, because MiniMax needs them. What an administrator has set for a whole computer can still apply.
- **What cannot be switched off ends in a refusal.** When Codex cannot read its settings, or a server of the person has a dot in its name, the chat does not start and says why.
- **No agent of another chat writes into it.** It would speak there as if it were the person. It cannot stop, rename or set up the chat either, and it cannot change, start or delete a timer that the person made for it.
- **It reads a copy that is made at the first question, and is told when.** The folder of a run would show half done work, and the project is the person's. The agent is also told which run Combraton merged before the copy was made, and that a run "may be in it" when it was merged in that very moment. Of a merge outside of the app nobody tells it anything. A copy whose time is not known is made anew. What changed since is in the answers of the tools, not in the copy.
- **The person's own chat has no end there.** When a run began in a chat of the person, this agent sees nothing from before the run, but all that the person wrote there after it, also about other things.
- **An answer has at most about 9,500 bytes.** A program may cut a longer one without a word, as that of Gemini does, and then an agent would think it had read everything. A long text comes in parts, and each part says how many there are and which are missing. Of a chat the last part comes first.
- **What the person asks there is told to no step and is not remembered.** It is a question about the work. As a word to a step it would change what the next agent does.

## 29 December 2026: a proposal in the chat about a workflow

- **The tool saves, the person applies.** The tool has nothing in its hands that changes a drawing or a run. The three calls that decide are a person's, refused to every program's key, and one file of the server leads to them. A test reads our code and names it.
- **The server knows which drawing the agent saw.** It notes the last one that the agent read in all its parts. An agent that could name it could also claim to know one that it never read. The note is not saved, so after a start of the app the agent reads once more.
- **The page never works out what a press does.** `showProposal` gives the drawing after it, each new command as a shell gets it, which steps run and which can be repeated, and one name for all of that. The press sends the name back.
- **When only a part can be done, the server makes the part.** It must pass the checker as a whole drawing by itself, and a new step whose only input was refused is left out with it. When nothing can stand alone, there is no button.
- **"Take it back" does not go back in the log.** It is a new change of the person with what is still as the proposal left it. After the end of a run it is refused, because any change there lets the run go on.
- **A change that an agent proposed goes into the log without words.** The words of a change count as the person's own, for later steps and in the memory. What they wrote in the chat about the workflow is shown beside the proposal and told to no step.
- **After such a change none of the person's older words is quoted**, as after a change by hand: nobody can tell which of them still hold.
- **What an agent may write only when it was asked for is marked, not refused.** That is another agent, model or effort, and an agent that may now change files. The server cannot tell what the person meant, but they can.
- **A proposal cannot touch how the folder of a run is made**, or which ignored files are copied. A drawing has no place for that, and an unknown field is refused.
- **Nothing is proposed for a run that was merged, given up or has no folder any more.** The person can run the work again.

## 29 December 2026: the files of a run while it works

- **Names first, lines when asked.** One call gives the names of all changed files, and another the lines of one. With 1,000 files, all lines at once are 2 MB for each look, the names 150 KB.
- **Nothing new is saved.** Which step changed a file is worked out from the points that the run saves anyway. Where those are missing, in old runs, the answer is "step not known" and never a guess.
- **What changes after the last step counts to that step**, until another one starts. A person who edits one of its files in the copy of the run sees those lines there too. The app cannot tell who wrote them.
- **The server opens a file by the run and its name, not by a path from the page.** Upstream's call for editors takes any path. Ours follows links first and stays in the folder of the run or the project, and only a person may ask.
- **Upstream's call for editors is a person's too.** `shell.openInEditor` takes any path, and with the Finder it starts an app or a script. So a program's key is refused there. That does not close every way: a key with the right to use terminals can still start something in one. Whether such a key should have that right is not decided.
- **The Finder points at a folder and does not open it.** On a Mac, opening a folder with the name of an app would start it.
- **A told file behind a linked folder does not open.** An agent can make such a link, and the name then hides where it leads. The price is that a file in a cloud folder that is a link has to be opened by hand.
- **A look leaves one copy, and git rests as long as it worked.** Each look had left a whole copy of every changed file in the run's repository, and with many files one look followed the other. A page of a very large run waits longer now, and the agents get the computer.

## 29 December 2026: every run can be opened, and there are three ways to a new one

A piece of work showed only its newest run. The older ones were saved, and nobody could reach them.

- **A run never turns into another one.** Running it again and starting from a step both make a new run, with its own folder, log and receipt. The old one stays as it was.
- **The drawing of the work changes with its run.** Else the person changes a step in the run, presses "Run it again", and an older drawing runs than the one on their screen. It gets a new number with that, so a page from before the change cannot start it. A step that nobody changed keeps its blanks. If the person has drawn something else for the next run meanwhile, that draft stays, and it is also what the page shows for the next run. The work takes each change once: it is saved together with its number, because a log can be read again and would else undo what the person drew since.
- **A start from a step is a new run and not a second path**, because a run has at most two paths and the person compares those. It uses the same code to find the place in the log and the files that were saved there. When there are none, as in a run from before they were saved, the start is refused. We never take the files of another moment for them.
- **It runs the drawing of now.** So the steps that it would keep must be the same in both drawings. Otherwise their results would stand under a text that no agent ever had.
- **Results that were taken over prove nothing in the new run.** A check that passed there passed on other files. The same rule holds for a second path.
- **Of all runs that share steps, one can go into the person's folder.** With two of them the folder would hold a mix, such as a file that only the first one made beside the code of the second, and no command ever ran on that. The choice is the person's until then. The changes of the other one are not lost: it can still be kept as a branch, and the refusal says so when that is possible.
- **Only a person can do all this.** `startRun` stays open for programs and is the first run only, so a script can still start work, but not repeat it without end.
- **A question starts only the run that it spoke of.** The page sends the number of that run back. When another run came in between, in a second window perhaps, nothing starts, and the answer says so.
- **A copy is always a draft with a name of its own.** It takes the drawing with its blanks and what was filled in, and not the filled drawing of a run. The person reads its commands again, because the new goal can stand in one of them.
- **A change that is saved is told as saved**, also when the run could not go on after it. Before, the person got an error, made the same change again, and was refused.
- **Telegram tells each end of a run once.** A run can go on after its end, so the number of its drawing is part of the key.

## 29 December 2026: a whole workflow on a schedule

- **A run by the clock is the person's run without the click.** It starts the same way and has the same rights, questions and permissions. It never answers, allows or merges anything.
- **The person agrees to one drawing, its commands, the folder of the project, and what gets a new folder ready.** When one of them is another later, the schedule pauses until they switch it on again. Any program that talks to our server can save the setup of a project, so without this it could put a command into a run that nobody looks at. A change that the person makes in such a run pauses it too: they said yes to that run, and not to every one after it.
- **A run keeps what gets its folder ready.** It is what was agreed to, or for the person's own run what was saved when they pressed. It is not read again when the folder is made or when the app starts again, because another command could have been saved in between. Only "Try again" by the person takes the one of now: they may just have mended it. A run of a schedule also stands still when its project has another folder by then.
- **What a chat says is kept at the yes too.** A drawing that was made from a chat takes its goal from there, and an agent can go on in a copy of it. A run by the clock takes both as they were when the person said yes. What they write there later goes along only after a new yes, and it pauses nothing. Their own start reads the chat anew, as before.
- **Only a person makes, changes, pauses, switches on or removes a schedule.** Everybody can read it.
- **A second run never starts while one is open**, whoever started it, and also when it waits for the person or stands still. The times in between are skipped and counted, and the next one is not made up for.
- **What was missed is one line.** A time counts for ten minutes, because a run at noon for nine o'clock can surprise the person at their work. After a week with the app closed nothing starts at once. Times during a pause are not missed: the person knows that it stands still.
- **The reason of a missed time is never a guess.** "Slept" is said only when nobody looked at the clock at that time, and "not running" only when the app was closed. In another time zone the line names the zone, because in the one before the time may never have been due. In all other cases it says only that the start came too late.
- **A new time zone counts from the next look on.** Node keeps the zone that the computer had at the start, so the app asks it to look again. On Windows that does not work: there a new zone counts after the next start of the app.
- **A schedule is read closely once a minute, at its time, and after a change.** The look every five seconds reads only a few plain columns, because this runs on a battery too.
- **A clock that was put back starts nothing twice.** The line of a due time stays when a run belongs to it. Lines about times that come after all are taken away.
- **The limit is for work, from one minute to a day.** Waiting for the person does not count, or an evening would end a run that only had a question. Its end is told as the end by the schedule, and never as the person's. So the runner keeps what stopped a step: a person, or the end of the run. Then its last line is "This command was stopped, because the run was ended.", also when the person ended it.
- **No dates, only days of the week or every few hours.** So there is no 31 February. The app's own rules for scheduled chats give the times, also when summer time begins and ends, so both lists always agree.
- **Our own table, and not the scheduled tasks of the app.** Those send a text to a chat, agents can change them, and they know nothing of a drawing. We use only their clock.

## 29 December 2026: whose words they are

- **The lines of an imported chat are not the person's words.** An import can come from another computer, and nobody can tell who typed them. A drawing that is made from such a chat takes its goal from what the person wrote after the import. The chat itself shows everything as before.
- **No agent changes the text of a scheduled task that a person made.** The app shows that text as theirs, and an agent could put its own there. The guard is in the tool of the agents, and nowhere else: a program with a key to the app can still change such a task. Agents can still switch it off, move it, or delete it, and change what an agent made.

## 29 December 2026: what a check prints while it runs

A check of ten minutes showed nothing until it ended.

- **It is kept in memory only, and only its end.** When the command ends, its output is saved as before (the last 20,000 letters). After a restart the command begins anew, and so does what is shown.
- **It is a call of its own, and each page looks once a second.** As a part of the run it would have gone to every open page, with the whole run, at each line. The command never waits for a page, and many pages cost as much as one.
- **Keys are taken out before the cut, and half words wait.** Output comes in pieces, so a key can arrive in two of them, and nobody can tell from the first half that it is one. So a long word at the end is a "…" until it is over. A password with spaces is held back from its first quote or tag on, because only the end shows that it is one. The price is a "…" or a "[hidden]" now and then in a harmless line. This finds what looks like a key and not every secret.
- **An ended check has the same kind of lines** (`lastLines`), beside the saved output. That one is still as the command printed it, also with a key in it.
- **Stop keeps what the person just watched.** A command that somebody stops often hangs, and its last lines say where. So they are saved, with "You stopped this command." on a line below. The step that is done again reads them too. The pause, the receipt and Telegram do not have them.
- **Telegram never gets what an agent said in full.** At the limit of a loop it had sent up to 800 letters of each side. Now it sends the short line of both cards, and says that the rest is in the app.
