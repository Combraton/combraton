# Combraton

Combraton is an app for running coding agents on your own computer: a normal agent chat, and the same work
as an easy drawing. It is built on T3 Code and it is early: the chat is here today, the drawing is not built yet.

![A chat in Combraton: the message, what the agent did, and its answer](combraton/docs/chat.png)

The app today. The agent in the picture is a free test agent that plays a recorded answer about a made up
project.

## Start it

You need Git, [Node](https://nodejs.org) 26.14.0, [pnpm](https://pnpm.io) 12.26.0, and a coding agent such
as Claude Code or Codex with your own account. We try it on macOS. Our automatic checks build it on Linux.
We have not tried Windows.

```sh
git clone https://github.com/Combraton/combraton.git
cd combraton
pnpm combraton
```

`pnpm combraton` installs what the app needs, builds it and starts it. The next time it builds only when a
file changed. Words after it reach the app, for example `pnpm combraton serve --port 4800`, which starts it
on another port and opens no browser.

To sign in, paste the full `pairingUrl:` address from the terminal into the browser tab that the app opens.
The app then helps you set up an agent. You can also sign in first with `claude auth login` or `codex login`.
Press Ctrl+C in the terminal to stop. Stop the app before you update it: a build empties the folder that a
running app reads.

The same as single steps:

```sh
pnpm install
pnpm exec vp run --filter combraton build
node apps/server/dist/bin.mjs
```

Where the app says `combraton <command>`, run `node apps/server/dist/bin.mjs <command>` in this folder.

Your data is in `~/.combraton` and the app uses port 4773. To keep the data somewhere else, set
`COMBRATON_HOME` to a folder. Combraton itself never opens `~/.t3`. A command that you type in its terminal
can. `~/.t3` is T3 Code's folder, so both can be installed.

## What works today

- Chat with coding agents, with their file changes and terminals, as in T3 Code v0.1.17.
- Our own name, data folder and port.
- No usage reports, feedback or updates go to or come from the T3 team.

## What does not work yet

- The drawing, the checks inside it and the receipt at the end.
- Going back to a finished step of a drawing and comparing two ways.
- Memory that agents share.
- There is no release or installer. You start it from the source.
- We do not ship a desktop app or a phone app. T3 Connect, T3's account service, is off.

The [roadmap](https://github.com/Combraton/combraton/issues/1) shows the order of the work, and
[design.md](combraton/docs/design.md) says what we are making.

## Take part

See [CONTRIBUTING.md](CONTRIBUTING.md). Report a security problem as [SECURITY.md](SECURITY.md) says.

## Licence and credit

[MIT](LICENSE).

Based on T3 Code v0.1.17 (MIT licence). Not made or endorsed by T3 Tools.
