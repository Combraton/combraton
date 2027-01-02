# Combraton

Combraton is an app for running coding agents, built on T3 Code v0.1.17 (MIT licence), which is copied here.
It runs on your computer and opens in the browser. It has its own data folder and no contact with the T3 team.

Combraton shows an agent chat, and the same work as a drawing: steps, checks, loops and questions to the
person. All six stages are built, and [releasing.md](combraton/docs/releasing.md) says how a release is made. An agent or a template makes the drawing, real
agents run it, a finished step can start a second path, one path can be merged, and a receipt says what was
proved. Agents share the memory of the project.
[design.md](combraton/docs/design.md) says why it is built this way. The drawing is for a person to see and
understand the work. That decides every choice about it.

## Where things are

| Path                         | What it holds                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| `combraton/drawing/`         | What a drawing and its steps are, the checker, and every call between page and server |
| `combraton/runner/`          | Runs the steps of a drawing, and says after each event what comes next                |
| `combraton/memory/`          | What agents and the person keep, shared by every agent of a project                   |
| `combraton/server/`          | Answers the calls of the page: works, runs, receipts                                  |
| `combraton/web/`             | The drawing on screen                                                                 |
| `combraton/telegram/`        | Questions and news in the person's own Telegram bot                                   |
| `combraton/brand/`           | Our mark, version and credit line                                                     |
| `combraton/upstream/`        | Gives a T3 release our name before we merge it                                        |
| `combraton/scripts/`         | Our checks, and the script that brings in a T3 release                                |
| `combraton/docs/`            | Design, glossary, decisions and `SEAMS.md`. `archive/` holds old plans that are void  |
| `apps/server/src/combraton/` | Our code inside T3's server                                                           |
| `apps/web/src/combraton/`    | Our code inside T3's web app                                                          |
| `apps/`, `packages/`         | T3 Code. We ship `apps/server`, `apps/web` and, as a Mac app, `apps/desktop`          |
| `docs/`, `skills/`           | T3 Code's own pages and skill                                                         |
| `.agents/skills/`            | How to run the app, and how to take a newer T3 release                                |

A new kind of step starts in `combraton/drawing/`.
[design.md](combraton/docs/design.md#where-a-new-kind-of-step-goes) says more. A new call between page and server is one
line in `combraton/drawing/src/views/calls.ts` and one in `combraton/server/src/handlers.ts`.

## Three ways to hurt yourself

1. **Stopping processes by name or pattern.** Never `pkill`, `killall`, `pgrep | kill`, or `kill` of a number
   you found by searching for a name or path. Other servers and agents run on the same machine. Stop only a
   process whose number you saved when you started it.
2. **Starting a server on real data.** `~/.combraton` holds a person's real Combraton data, and `~/.t3` holds
   an installed T3 Code's. Give every test server a new folder with `--base-dir`, `--home-dir` or
   `COMBRATON_HOME`. Never use `~/.t3` for anything.
3. **Setting `VITE_HTTP_URL` or `VITE_WS_URL` for development.** The dev server has one address and passes
   requests on to the server. These variables build your own address into the web app and break other browsers.

## Commands

Needs Node 26.14.0 and pnpm 12.26.0. Run these from the repository root.

```sh
pnpm combraton                            # install, build when a file changed, start on your real data
pnpm install
pnpm dev --home-dir <new folder>          # development server, open the pairingUrl it prints
pnpm exec vp run --filter combraton build        # build what we ship: the server with the web app in it
node apps/server/dist/bin.mjs serve --base-dir <new folder> --port <free port>    # start the built app
pnpm combraton:check                      # our checks, a few seconds
pnpm combraton:clicks                     # after a build: a person's journeys in a browser
pnpm combraton:desktop                    # build Combraton.app, the Mac app (Apple chip)
pnpm run check:changed origin/upstream-renamed    # format, types, lint, unused code and tests for what we changed
pnpm exec vp test run combraton/upstream/rename.test.ts     # one test file
pnpm exec vp run --filter './combraton/*' test              # the tests of our packages
pnpm exec vp test run apps/server/src/combraton             # the tests of our server code
```

Do not use `pnpm build`: it also builds other apps, which we do not ship.

Some checks look at the built app, so `pnpm combraton:check` does not run them. After a build, run each one
that [combraton/scripts](combraton/scripts/README.md) marks "after a build".

T3's files carry our name: `combraton/upstream/` renames each release before we merge it, so `T3CODE_HOME` is
`COMBRATON_HOME` and `@t3tools/shared` is `@combraton-base/shared`. Write our name in them too. In a comment there,
call T3 Code "upstream". `pnpm combraton:check` fails on T3's name outside our own folders and guides.

## Rules that no check can test

- Words on screen are plain English. Use the same word on screen, in code and in documents:
  [glossary.md](combraton/docs/glossary.md).
- In the app, show green only when a command passed. An agent's approval is not proof.
- When a change makes the drawing harder to read, the change is wrong.
- One idea has one place. Look for an existing helper first, in T3's code too.
- When you replace something, remove the old thing in the same commit.
- Names are whole words.
- Before you change a package, read its `README.md`. Keep it true.
- Before you change a T3 file, read [upstream-AGENTS.md](combraton/docs/upstream-AGENTS.md), T3's own rules.
  Add the file's row to [SEAMS.md](combraton/docs/SEAMS.md) in the same commit.

Where T3's rules differ from this file, this file wins. That file still has T3's names: read `.combraton` for
`.t3` and `COMBRATON_` for `T3CODE_`. Skip what needs `.repos` (we do not carry it), and use `run-combraton` for
the test skills it names.

Push or open a pull request only when you are asked. Never push to `main` and never force a push.
`upstream` is T3 Code as released: only `combraton/scripts/import-upstream.sh` changes it. `upstream-renamed` is the
same with our name: only `combraton/upstream/record-release.ts` changes it.
