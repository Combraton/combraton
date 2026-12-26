# Contributing to Combraton

Thank you for being here. Combraton is in beta, so a good bug report is worth as much as code.

- [Ways to help](#ways-to-help)
- [Before you start](#before-you-start)
- [Set up](#set-up)
- [Find your way](#find-your-way)
- [Check your change](#check-your-change)
- [Changing T3 Code's files](#changing-t3-codes-files)
- [The pull request](#the-pull-request)

Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md). Security problems go in private, as
[SECURITY.md](SECURITY.md) says.

## Ways to help

- **Try it and tell us what got in your way.** Most of all on Windows or Linux, in Safari or Firefox, with
  Gemini or Telegram, or with a screen reader. We have not tested these with the real thing.
- **Report a bug** with the [bug form](https://github.com/Combraton/combraton/issues/new/choose).
- **Make the words clearer,** in the app or in the documents.
- **Mend something.** The [roadmap](ROADMAP.md) says where we are going.

Combraton is built on T3 Code. Please bring problems with Combraton to us, not to the T3 team.

## Before you start

- **A bug, or a small fix:** open a pull request.
- **A new feature, a large change or a change of design:** open an
  [issue](https://github.com/Combraton/combraton/issues) first and wait for an answer. The
  [roadmap](ROADMAP.md) and [design.md](combraton/docs/design.md) say what we are making.

Work written with a coding agent is welcome. You answer for it: read it, run it, and say in the pull request what
you checked yourself.

## Set up

You need Git, Node 26.14.0 and pnpm 12.26.0.

```sh
git clone https://github.com/Combraton/combraton.git
cd combraton
pnpm install
pnpm dev --home-dir <new folder>
```

Open the `pairingUrl` that the last command prints. Always give it a new folder, so your real data in
`~/.combraton` stays untouched.

## Find your way

| You want to change                            | Start in                                                |
| --------------------------------------------- | ------------------------------------------------------- |
| What a drawing is, its rules, a template      | `combraton/drawing/`                                    |
| How a run goes on, second paths               | `combraton/runner/`                                     |
| What agents remember                          | `combraton/memory/`                                     |
| The drawing, Compare or the receipt on screen | `combraton/web/`                                        |
| Questions in Telegram                         | `combraton/telegram/`                                   |
| How our code meets the server or the web app  | `apps/server/src/combraton/`, `apps/web/src/combraton/` |
| The chat, the terminal, the settings          | `apps/`, `packages/` (T3 Code's files, see below)       |

Every package of ours has a `README.md` with its rules. [AGENTS.md](AGENTS.md) has all commands, and the mistakes
that can cost you data. It is for people as much as for coding agents. Use the words of the
[glossary](combraton/docs/glossary.md), on screen and in code.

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
[run-combraton](.agents/skills/run-combraton/SKILL.md). Tests use made up agents, so they cost nothing.

A mended bug needs a test that fails without the mend.

## Changing T3 Code's files

Most of this repository is T3 Code, with our name in it. Write our name in those files too. Keep your change in
`combraton/` when you can. Every T3 file that you change or remove needs a row in
[SEAMS.md](combraton/docs/SEAMS.md): the path, why, and how to do it again after a newer T3 release.

## The pull request

- One problem per pull request.
- Title in the [conventional commits](https://www.conventionalcommits.org) form, such as
  `fix: keep the data folder on restart`.
- Say what changed, how you checked it and what you saw. Say what you could not check.
- A change on screen needs a picture. Show no names, paths or projects that are private.
- All checks on GitHub must be green before we merge.

Your change is under the [MIT licence](LICENSE) of this repository.
