# Contributing

Thank you for looking. Combraton is early, and much of it is not built yet.

## Before you start

- **A bug, or a small fix:** open a pull request.
- **A new feature, a large change or a change of design:** open an
  [issue](https://github.com/Combraton/combraton/issues) first and wait for an answer. The
  [roadmap](https://github.com/Combraton/combraton/issues/1) and [design.md](combraton/docs/design.md)
  say what we are making.

## Set up

You need Node 26.14.0 and pnpm 12.26.0.

```sh
git clone https://github.com/Combraton/combraton.git
cd combraton
pnpm install
pnpm dev --home-dir <new folder>
```

Open the `pairingUrl` that the last command prints. Give it a new folder, so your real data stays untouched.

[AGENTS.md](AGENTS.md) says where things are, what the commands are and which mistakes can cost you data.
It is for people as much as for coding agents.

## Check your change

```sh
pnpm combraton:check
pnpm run check:changed origin/upstream-renamed
```

Some tests of the web app run in a browser. Install it once:

```sh
node apps/web/node_modules/playwright/cli.js install --only-shell chromium
```

The first command above also runs before every commit. GitHub runs both on your pull request. If you
changed what the app does or shows, also build it and look:
[run-combraton](.agents/skills/run-combraton/SKILL.md).

## Changing T3 Code's files

Most of this repository is T3 Code, with our name in it. Write our name in those files too. Keep your change in `combraton/` when you can. Every T3 file that you
change or remove needs a row in [SEAMS.md](combraton/docs/SEAMS.md): the path, why, and how to do it again
after a newer T3 release.

## The pull request

- One problem per pull request.
- Title in the [conventional commits](https://www.conventionalcommits.org) form, such as
  `fix: keep the data folder on restart`.
- Say what changed, how you checked it and what you saw. Say what you could not check.
- A change on screen needs a picture. Show no names, paths or projects that are private.

Your change is under the [MIT licence](LICENSE) of this repository.
