# @combraton/scripts

## What it is

The checks that keep our code clean, the click tests, the build step of the start command, the command that builds the Mac
app, and the script that brings in a new T3 Code release.

## How to use it

From the repository root:

```sh
pnpm combraton                                   # install, build when a file changed, start
pnpm combraton:check                             # all checks, a few seconds
node combraton/scripts/check-seams.ts            # one check
pnpm combraton:clicks                            # after a build: the journeys of a person in a browser
node combraton/scripts/check-hosts.ts            # after a build: no address of the T3 team
pnpm combraton:desktop                           # Combraton.app for a Mac with an Apple chip
node combraton/scripts/check-data-folder.ts      # after a build: T3 Code's data is left alone
node combraton/scripts/check-no-connect.ts       # after a build: the server refuses Connect
node combraton/scripts/check-npm.ts              # after a build: npm is never asked for our name
node combraton/scripts/check-start.ts            # after a build: it starts, also after a hard stop
node combraton/scripts/check-npm-start.ts <folder> <version>  # with the files of an npm release: `npx combraton` starts
combraton/scripts/import-upstream.sh v0.1.17     # put a T3 release on the upstream branch
node combraton/scripts/split-contracts-imports.ts # at an update: imports from the contracts package
```

The checks compare with the `upstream-renamed` branch, T3's releases with our name, or with
`origin/upstream-renamed` when that one is newer.
While a merge is open, `check-seams` compares with the newest release that either side holds.

## Rules

- `check-seams`: `combraton/docs/SEAMS.md` has two tables. Every T3 file that we removed is named under "Left out", and is not here. Every other T3 file that differs has a row under "Changed", which says why and how to redo it, and every such row has a file that differs. No path is listed twice. `combraton/upstream` reads the first table to take a release without those files.
- `check-boundaries`: imports go one way. `drawing` and `memory` import none of our packages. `runner`, `web` and `telegram` may import `drawing`. `server` may import `drawing`, `runner` and `memory`. `apps/server/src/combraton/` may import `drawing`, `runner`, `memory`, `server` and `telegram`. `apps/web/src/combraton/` may import `drawing` and `web`. Neither glue folder imports the other. Nothing in `combraton/` imports from `apps/`. T3's code imports our packages only from the two glue folders, except `packages/contracts`, which may import `drawing`. `brand` (our name and mark) is the one addition: it imports none of our packages, and `apps/web/src/combraton/`, `combraton/scripts` the two `vite.config.ts` files that bundle the app and `providerCompatibility.ts`, which needs the version of T3 Code, may import it. `upstream` imports none either, and only `combraton/scripts` may import it. It reads `import`, `export ... from`, `import()`, `require()`, `vi.mock`, `vi.doMock` and `new URL(..., import.meta.url)`. It does not read `require.resolve`, `import.meta.resolve`, `import.meta.glob`, `vi.importActual`, template strings with a value, or `.astro` files.
- `check-docs`: a package has a `README.md` with these five headings at level two, in any order: What it is, How to use it, Rules, Where things are, How to test it. Each glue folder has a `README.md` too, with any headings. Every exported name of ours has a `/** ... */` comment right above it, tests aside. A name passed on from another module needs none. A code file of ours (`combraton/` and the glue folders) has at most 300 lines, and an `AGENTS.md` at most 120. Notes and data have no limit.
- `check-words`: the app's own sentences say "thread" in the code, and the screens say "chat". `englishWords.json` in the web glue folder holds our wording of each, and the app looks it up there. Sentences that count ("1 file", "2 files") stand there too, or the browser would count in its own language. A new sentence of either kind needs the list anew.
- A function of ours has at most 50 lines. The linter checks that (`vite.config.ts`), so there is no script for it.
- A check reports every problem it finds, in words a new person understands.
- A check is pure functions that take data, plus a few lines that read the repository.

## Where things are

- `check-seams.ts`: the SEAMS.md check.
- `check-boundaries.ts`: the direction of imports.
- `check-docs.ts`: READMEs, doc comments and file length.
- `check-words.ts`: our word "chat" in the app's own sentences. With `--write` it makes the list anew.
- `check.ts`: runs `check-seams`, `check-name`, `check-boundaries`, `check-docs` and `check-words`.
- `build-desktop-app.ts`: builds the unsigned Mac app into `release/desktop/`, with the build script we took over. It writes no update feed, and gives the packager a `pnpm` it can start. It refuses while the server or the app of this checkout runs, and it replaces the last app only when the build succeeded.
- `build-app.ts`: the build step of `pnpm combraton`. It builds only when a file that git has or would add changed since the last build, or the built app is gone.
- `check-name.ts`: finds T3's name in a text, a path or a package name. The rules and exceptions of `combraton/upstream/` say what counts.
- `check-hosts.ts`: fails when a built file holds an address of the T3 team. An address that stays is on its short list with the reason. It also covers the packages of other people that the build holds, which `check-name.ts` does not read. It is not part of `check.ts`, because it needs a build. GitHub runs it in the build job. Given folders, it reads those: `node combraton/scripts/check-hosts.ts release/desktop/mac-arm64/Combraton.app/Contents/Resources` for the Mac app. GitHub reads the desktop bundle, without building the app, in its own job.
- `built-files.ts`: reads the built app for `check-hosts.ts`, also what is packed into `app.asar`.
- `check-data-folder.ts`: in a made up home folder, points these at `.t3`: the data folder, the service launcher, the trace file, the ssh helper, the database script, the worktrees folder and a Codex agent's home. It fails unless each is refused, without a stack trace from the built app, and `.t3` stays byte for byte the same. It also starts the server with `CODEX_HOME` and `CLAUDE_CONFIG_DIR` inside `.t3` and stand-in agent programs in PATH, which write into every folder those variables name and must leave `.t3` as it was. The server does not start a Claude whose home would be the variable's, so the check sets up a second Claude with a home of its own. It sets up Muse too, whose library starts `muse` itself. The check fails when a stand-in never ran. Other ways a path can reach `.t3` have unit tests only. It is not part of `check.ts`, because it needs a build. GitHub runs it in the build job.
- `data-folder-attempts.ts`: the list of commands `check-data-folder.ts` tries.
- `check-no-connect.ts`: starts the built server in a made up home folder, with a fake tunnel program, and asks it to link to T3 Connect and to install that program. It fails unless both are refused. It is not part of `check.ts`, because it needs a build. GitHub runs it in the build job.
- `check-npm.ts`: our `combraton` package on npm holds no app yet, it only says how to start. Starts the built server with stand-ins for npm and its like, asks what the settings page asks and runs `combraton update`. It fails if a stand-in was given the name.
- `check-start.ts`: starts the built server in a made up home folder, ends it like a power cut and starts it again. It fails unless the page answers both times. GitHub runs it on Windows, where the other checks of the built app do not run.
- `check-mac-stop.ts`: stops the first start of our npm package 20 times while macOS checks the new program, and after each time starts a program that was made just then. Killing and deleting a program in that moment may leave a Mac unable to start new ones, so it runs only at GitHub, in `programs.yml`.
- `check-npm-start.ts`: installs our npm package as a person does, in a made up home folder, and starts the app with `npx combraton`. The programs come from a small server of its own. It fails unless a program that was swapped together with its sum is refused, a stopped first start leaves nothing, two first starts at once both work, a Node that is too old is named, the page loads, a second start downloads nothing and Ctrl+C ends it. GitHub runs it in `programs.yml`, on each system that we build a program for.
- `check-ssh-start.ts`: runs the script with which the Mac app sets up another computer, against a release without programs and against one with them. GitHub runs it in `programs.yml`.
- `npm-starter.test.ts`: what the npm package does when its first start goes wrong, with made up programs.
- `own-console.py`: presses Ctrl+C on Windows, for `check-npm-start.ts`.
- `release-server.ts`: stands in for the files of a release on GitHub, for these two.
- `built-server.ts`: starts and calls the built app for `check-data-folder.ts`, `check-no-connect.ts`, `check-npm.ts`, `check-start.ts` and the click tests. A call without an answer fails after 30 seconds.
- `clicks/`: opens the built app in a browser and walks through it like a person, with made up agents. It has its own [README](clicks/README.md).
- `source.ts`: the TypeScript parser the checks read code with.
- `testkit.ts`: temporary git repositories for the tests.
- `repository.ts`: what the checks share: our folders, git, and how problems are printed.
- `import-upstream.sh`: the release import.
- `split-contracts-imports.ts`: for a T3 release whose contracts package has no single entry any more. It gives each name in our imports the file that offers it, and says which names none offers.
- `.github/workflows/combraton.yml`: how GitHub runs the checks.
- `.github/workflows/programs.yml`: how GitHub builds the programs for npm.

## How to test it

```sh
pnpm exec vp test run combraton/scripts
```
