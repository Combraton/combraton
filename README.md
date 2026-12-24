<p align="center">
  <img src="combraton/brand/icons/linux.png" width="96" alt="The mark of Combraton: two lines that cross">
</p>

<h1 align="center">Combraton</h1>

<p align="center">An app for running coding agents where you can see the work.</p>

<p align="center">
  <a href="#start-it">Start it</a> ·
  <a href="#what-works-today">What works today</a> ·
  <a href="https://github.com/Combraton/combraton/issues/1">Roadmap</a> ·
  <a href="CONTRIBUTING.md">Take part</a>
</p>

Coding agents such as Claude Code and Codex are good at one task. In larger work it gets hard to see what
they did, why they did it, and what was really checked. Combraton runs your agents on your own computer in
one chat. Later it will show the same work as a simple drawing that you can read, change and review.

> **Combraton is early.** The chat works today. The drawing is not built yet.

![A chat in Combraton: the message, what the agent did, and its answer](combraton/docs/chat.png)

The app today. The agent in the picture is a free test agent that plays a recorded answer about a made up
project.

## The idea

A drawing shows who does what, where the work stops for you, and what proves that it is right. This one is a
sketch of the plan, not a picture of the app:

![Your goal, Claude builds, the tests run, Codex reads it, you decide, receipt. When the tests fail, Claude tries again, at most 3 times](combraton/docs/idea.svg)

- **You can follow it.** Click a step to see everything the agent did.
- **You can try another way.** Go back to a finished step, take a second path, and compare both.
- **Green means one thing:** a command passed. When an agent says "looks good", that is not proof.
- **The receipt is honest.** It says what was asked, done and proved, and also what was not proved.

[design.md](combraton/docs/design.md) has the whole plan.

## What works today

- **One chat for your agents.** We test Claude Code and Codex. You can also set up others, such as
  OpenCode, Pi and Google Antigravity, but we have not tested those yet.
- **See the work.** Every chat shows the files that changed and the commands that ran.
- **Work side by side.** A chat can use your project folder, or a separate copy with its own git branch.
- **Go back.** The app saves your project's files as an agent works, so you can return to an earlier point.
- **You choose the limits.** An agent can ask before it acts, or work without asking.

Most of this comes from [T3 Code](https://github.com/pingdotgg/t3code), which Combraton is built on.

**Not there yet:** the drawing, memory that agents share, an installer, a release and a desktop app that
you can download. You start Combraton from its source, or build the Mac app from it. There will be no phone
app.

## What comes next

| Stage                          | What you get                                                        | State |
| ------------------------------ | ------------------------------------------------------------------- | ----- |
| 1. Base                        | The chat, under our own name and with its own data folder           | Done  |
| 2. First real drawing          | A small drawing runs real agents                                    | Next  |
| 3. Full drawing                | An agent draws the work from your goal, and you can change it       |       |
| 4. Try another way and compare | Two paths from the same step, side by side                          |       |
| 5. Shared memory               | Decisions and findings that every agent can use                     |       |
| 6. Receipt and templates       | An honest account at the end, drawings you can reuse, first release |       |

The [roadmap](https://github.com/Combraton/combraton/issues/1) says more about each stage.

## Start it

You need:

- [Git](https://git-scm.com)
- [Node](https://nodejs.org) 26.14.0
- [pnpm](https://pnpm.io) 12.26.0
- a coding agent, such as Claude Code or Codex, with your own account

```sh
git clone https://github.com/Combraton/combraton.git
cd combraton
pnpm combraton
```

1. The first start installs and builds the app, so it takes a few minutes. Later it builds only when a file
   changed.
2. Your browser opens a page that asks you to sign in. Copy the full `pairingUrl:` address from the terminal
   and paste it into that browser tab.
3. The app helps you set up an agent. If you already use `claude` or `codex` in your terminal, it finds them.
4. Add a project folder and write your first message.

Press Ctrl+C in the terminal to stop the app. To update, stop it first, then run `git pull` and
`pnpm combraton` again.

We try it on macOS. On Linux only our automatic checks build and test it. We have not tried Windows.

<details>
<summary>Another port, another data folder, and single steps</summary>

Words after `pnpm combraton` reach the app. This starts it on another port and opens no browser:

```sh
pnpm combraton serve --port 4800
```

To keep the data somewhere else, set `COMBRATON_HOME` to a folder.

The same as single steps:

```sh
pnpm install
pnpm exec vp run --filter combraton build
node apps/server/dist/bin.mjs
```

Where the app says `combraton <command>`, run `node apps/server/dist/bin.mjs <command>` in this folder.

</details>

## An app on your Mac

On a Mac with an Apple chip you can build Combraton as an app. You also need [Rust](https://rustup.rs) and
Apple's command line tools (`xcode-select --install`).

Stop Combraton before you build.

```sh
pnpm install
pnpm combraton:desktop
```

The command ends by saying where `Combraton.app` is. The app has the same chats as `pnpm combraton` and keeps
them in the same place, so use one of the two at a time.

- **Closing the window stops nothing.** Click Combraton in the Dock to come back.
- **Quitting stops the runs.** When runs are at work, the app asks once: "1 run is at work. Quitting stops
  it. When you open Combraton again, it goes on or asks you to continue." For more runs: "2 runs are at work.
  Quitting stops them. When you open Combraton again, they go on or ask you to continue."
- **It can tell you when a run needs you.** Choose **Tell me when it needs me** at a run, or set it in
  **Settings**, **General**. A message names the project, not the work or what an agent wrote. The number on
  the Dock icon shows what waits, with or without messages. We have not seen whether macOS shows the messages
  of an app that Apple has not signed. With a browser window and the app open at the same time, one question
  gives two messages: that stays, because macOS may not show the app's message at all, and two messages are
  better than none.
- **A `combraton://work/…` link opens that run.** A link starts, answers and allows nothing.

Apple has not signed the app, so if macOS refuses to open it, open **System Settings**, then **Privacy &
Security**, and click **Open Anyway**. You need to do this only once.

## Good to know

- **New chats start with full access.** The agent can then change files and run commands without asking. To be
  asked first, choose **Supervised** below the message box.
- **Your data stays on your computer,** in `~/.combraton`. Your agents send your messages and code to their own
  makers, just as they do without Combraton.
- **We collect nothing.** No usage reports, crash reports or feedback go to us or to the T3 team.
- **The app looks up a few public things:** new versions of your agents, a list of models and their prices.
  You can switch off **Provider update checks** in the settings.
- **T3 Code can be installed beside it.** Combraton itself never opens T3 Code's folder `~/.t3`. A command that
  you type in its terminal can.

## How the code is organised

| Folder                                                  | What it holds                                                                                     |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `combraton/`                                            | Our own packages, checks and documents                                                            |
| `apps/server/src/combraton/`, `apps/web/src/combraton/` | The small part that joins our code to the server and the web app                                  |
| `apps/`, `packages/`                                    | T3 Code with our name in it. [SEAMS.md](combraton/docs/SEAMS.md) lists every file that we changed |
| `docs/user/`                                            | The [user guide](docs/user/README.md)                                                             |

[AGENTS.md](AGENTS.md) has the commands and the rules. It is for people as much as for coding agents.

## Take part

Combraton is young, so ideas and bug reports help a lot. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Found a
security problem? Please report it in private, as [SECURITY.md](SECURITY.md) says.

## Licence and credit

[MIT](LICENSE).

Based on T3 Code v0.1.17 (MIT licence). Not made or endorsed by T3 Tools.
