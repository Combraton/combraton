<p align="center">
  <img src="combraton/brand/icons/linux.png" width="96" alt="The mark of Combraton: two lines that cross">
</p>

<h1 align="center">Combraton</h1>

<p align="center">
  <strong>Run coding agents as a drawing you can read, change and check.</strong><br>
  Open source, on your own computer, with the agents you already use.<br>
  An unofficial fork of T3 Code, not made or endorsed by T3 Tools.
</p>

<p align="center">
  <a href="https://github.com/Combraton/combraton/actions/workflows/combraton.yml"><img src="https://github.com/Combraton/combraton/actions/workflows/combraton.yml/badge.svg?branch=main" alt="Checks on main"></a>
  <a href="#status"><img src="https://img.shields.io/badge/status-beta-b4531a" alt="Status: beta"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="Licence: MIT"></a>
  <a href="#built-on-t3-code"><img src="https://img.shields.io/badge/built%20on-T3%20Code%20v0.1.17-555" alt="Built on T3 Code v0.1.17"></a>
</p>

<p align="center">
  <a href="#start-it">Start it</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="combraton/docs/guide.md">Guide</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="combraton/docs/drawing-dark.png">
  <img src="combraton/docs/drawing.png" alt="A drawing at work: two agents have read the code, one has planned, you chose 6 hours, and Codex builds. A review and the tests come next, each with an arrow back">
</picture>

> [!WARNING]
> **Combraton is in beta. Use it at your own risk.** Agents change files and run commands on your computer.
> New chats start with full access and ask nothing, and a drawing does not ask before each command. No agent is
> locked into its folder. Things can break or change between versions. Use it only in projects that you trust,
> commit your work first, and keep a backup of what you cannot lose.

## Why

Coding agents such as Claude Code and Codex are good at one task. In larger work it gets hard to see what they
did, why they did it, and what was really checked.

Combraton starts as a normal chat with your agent. When the work is larger, it becomes a drawing: who does what,
where it stops for you, and what proves that it is right. You read it before it runs, and at the end you get an
honest receipt.

## What it does

- **Draws the work from your goal.** Write what you want, and an agent draws the steps. Or start from a template:
  "Build, then review", "Build a feature", "Fix a bug" or "Research a decision". You can change every step.
- **Lets agents work together.** One builds, another reviews, and a command proves it. Where the drawing has an
  arrow back, a review or a test that finds a problem sends the work back, up to a limit that you see.
- **Stops for you.** A question waits on its card and under **Needs you**, and can also reach you in Telegram.
- **Tries another way.** Go back to a finished step, say what should be different, and run a second path beside
  the first. Compare both and keep the better one.
- **Tells you what was proved.** Green means one thing: a command passed on the files that are there now. An
  agent's approval is never green. The receipt lists what was proved and what was not.
- **Remembers.** Later agents of a project get the decisions and findings that fit their work, whichever agent
  wrote them. You can confirm, change or drop each note.
- **Brings the work home.** Merge a path into your folder, keep it as a git branch, or open a pull request. Only
  you can press these buttons.

**Two paths side by side:**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="combraton/docs/compare-dark.png">
  <img src="combraton/docs/compare.png" alt="The page Compare: what each path tried, that the tests passed in both, and what you leave out when you take one">
</picture>

**The receipt at the end:**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="combraton/docs/receipt-dark.png">
  <img src="combraton/docs/receipt.png" alt="A receipt: what was asked, done, proved and not proved, what you decided, and a note of an agent to keep or drop">
</picture>

**A normal chat, which can grow into a drawing:**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="combraton/docs/chat-dark.png">
  <img src="combraton/docs/chat.png" alt="A chat: the message, the answer, the file that changed, and that nothing was proved because no check ran">
</picture>

In all pictures, made up agents work on a made up project.

## Start it

There is no download yet, so you build it from this repository. You need:

- [Git](https://git-scm.com)
- [Node](https://nodejs.org) 26.14.0
- [pnpm](https://pnpm.io) 12.26.0
- a coding agent, such as Claude Code or Codex, with your own account

```sh
git clone https://github.com/Combraton/combraton.git
cd combraton
pnpm combraton
```

On Windows, type `pnpm.cmd combraton` when PowerShell says that running scripts is disabled.

1. The first start installs and builds the app, so it takes a few minutes. Later it builds only when a file
   changed.
2. Your browser opens a page that asks you to sign in. Copy the full `pairingUrl:` address from the terminal
   and paste it into that browser tab.
3. The app helps you set up an agent. If you already use `claude` or `codex` in your terminal, it finds them.
4. Add a project folder and write your first message.

Press Ctrl+C in the terminal to stop the app. To update, stop it first, then run `git pull` and
`pnpm combraton` again.

On a Mac with an Apple chip you can also [build it as an app](combraton/docs/mac-app.md).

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

### Your first drawing

The project must be a git repository with at least one commit.

1. Open a chat of your project. Under the text box, choose **Workflow**.
2. Click **Build, then review**. Write what to build and a command that proves it, such as your test command.
   On Windows it runs in `cmd.exe`. Press **Show the drawing**. Or choose **Draw it for me**, write your
   goal and press **Draw the workflow**.
3. Claude Code builds and Codex reviews (click a card to change that). Press **Run**, then **Save and run**.
4. When it asks **Do you want to keep this work?**, press **Keep it**.
5. Press **Receipt** and read **Proved** and **Not proved**.
6. To try a second way, click the card **Build it**, press **Redo this step**, say what should be different
   and press **Redo this step** again. Answer what it asks you.
7. Press **Compare**, **Take the new path**, then **Merge into your folder** (or **Merge with N things not proved**).

The [guide](combraton/docs/guide.md) explains every screen.

## Good to know

- **New chats start with full access.** The agent can then change files and run commands without asking. To be
  asked first, choose **Supervised** below the message box.
- **A drawing runs in a folder of its own, but its agents are not locked in there.** A command can change files
  elsewhere. Files that git ignores are not compared, and a merge does not bring them.
- **Your data stays on your computer,** in `~/.combraton`. Your agents send your messages and code to their
  own makers, just as they do without Combraton. If you connect Telegram, questions, commands, results and a
  short receipt go through Telegram's servers.
- **We collect nothing.** No usage reports, crash reports or feedback go to us or to the T3 team.
- **The app looks up a few public things:** new versions of your agents, a list of models and their prices.
  You can switch off **Provider update checks** in the settings.
- **Speech stays on your computer unless you choose otherwise.** The first press of the microphone downloads a speech
  model from Hugging Face and a speech library from T3's GitHub. If you set up a cloud service for speech, your
  recordings go there.
- **MiniMax works through the program `claude`,** with its own key. A program in the project could read that key.

## Status

Combraton is in beta. All parts described here are built, and there is no release yet.

| What           | How far it is tested                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Agents         | Real runs with Claude Code, Codex and MiniMax. Gemini only against a made up service                                                                         |
| Telegram       | Only against a made up service                                                                                                                               |
| macOS          | We use it and test it here                                                                                                                                   |
| Linux          | Our automatic checks build it and click through it. Nobody has used it by hand                                                                               |
| Windows        | Our automatic checks run our own tests and start the server, without clicks through the page. Real agents, Telegram and the desktop app are not tested there |
| Browsers       | Chromium. Safari and Firefox are not tested                                                                                                                  |
| Screen readers | Built with them in mind, not tried with a real one                                                                                                           |

Found something that does not work? [Tell us](https://github.com/Combraton/combraton/issues/new/choose).

## Built on T3 Code

Combraton is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code) v0.1.17, an open source app by T3 Tools for
running coding agents. We did not want to build a good agent chat again, so we started from one.

**From T3 Code** come the chat, the connections to the agents, their logins, separate work folders, saved points,
the changes view, the terminal, source control and the engine that keeps a run going after a restart.

**Ours** are the drawing and its checker, the runner, second paths and Compare, merging, the receipt, the shared
memory, templates, questions through Telegram, and the look of the app.

```mermaid
flowchart TB
  subgraph ours["Combraton"]
    screens["Screens: drawing, compare, receipt, memory, templates"]
    telegram["Telegram: questions and answers"]
    server["Server: drawings, runs, receipts"]
    drawing["Drawing: its steps and rules"]
    runner["Runner: what comes next, second paths"]
    memory["Memory: notes for the agents"]
  end
  subgraph base["T3 Code"]
    chat["Web app: chat, changes, terminal"]
    engine["Server: agents, folders, saved points, workflow engine"]
  end
  agents["Claude Code, Codex, Gemini, MiniMax"]

  screens --> server
  telegram --> server
  server --> drawing
  server --> runner
  server --> memory
  runner --> engine
  chat --> engine
  engine --> agents
```

An arrow means "uses".

How we keep the two apart, so that newer versions of T3 Code can still come in:

- **Our code has its own place.** About 88,000 lines, with 71,000 more of tests, are in `combraton/` and in two
  folders that join it to the server and the web app. Our packages never import from T3 Code's apps.
- **Every change to a T3 Code file is written down.** [SEAMS.md](combraton/docs/SEAMS.md) names each file, says why
  we changed it and how to do it again. An automatic check fails when one is missing.
- **It stands beside T3 Code.** Combraton has its own name, port and data folder. It never opens T3 Code's
  folder `~/.t3` by itself, and reports nothing to the T3 team.

| Folder                                                  | What it holds                                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------------- |
| `combraton/`                                            | Our own packages, checks and documents                                    |
| `apps/server/src/combraton/`, `apps/web/src/combraton/` | Joins our code to the server and the web app                              |
| `apps/`, `packages/`                                    | T3 Code with our name in it                                               |
| `docs/user/`                                            | The [user guide](docs/user/README.md) of the parts that come from T3 Code |

Thank you to the T3 Code team and its contributors. Combraton is not made or endorsed by T3 Tools. Please bring
problems with Combraton to us, not to them.

## What comes next

1. **Now, the beta:** use it on real work and mend what breaks. Test Gemini, Telegram, Safari, Firefox and Windows
   with the real thing.
2. **The first release:** start it with one command, with nothing to clone or build.
3. **After that:** more than one agent changing files at the same time, templates you change in words, and our own
   runner and memory engine.

The [roadmap](ROADMAP.md) says more.

## Documents

| Document                                 | What it is for                                       |
| ---------------------------------------- | ---------------------------------------------------- |
| [Guide](combraton/docs/guide.md)         | How to use every part                                |
| [Glossary](combraton/docs/glossary.md)   | What our words mean                                  |
| [Design](combraton/docs/design.md)       | What we are making, why, and how it fits together    |
| [Decisions](combraton/docs/decisions.md) | Why we chose what we chose                           |
| [AGENTS.md](AGENTS.md)                   | Commands and rules, for people and for coding agents |
| [Changelog](CHANGELOG.md)                | What changed                                         |

## Contribute

Ideas, bug reports and pull requests help a lot, and so does trying it on a computer that is not like ours.
Start with [CONTRIBUTING.md](CONTRIBUTING.md). Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md).
Found a security problem? Please report it in private, as [SECURITY.md](SECURITY.md) says.

## Licence

[MIT](LICENSE). It comes without any warranty.

Based on T3 Code v0.1.17 (MIT licence). Not made or endorsed by T3 Tools. The names and logos of T3 Tools are
theirs, as [TRADEMARK.md](TRADEMARK.md) says.
