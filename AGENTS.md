# Combraton

Combraton is an app for running coding agents where you can see the work: a normal agent chat, and the same work as a simple drawing. It is built on T3 Code (MIT). It is early: today this repository is T3 Code v0.1.17 plus our first changes, and the drawing does not exist yet.

## Where things live

- Everything of ours lives in `combraton/`. The rest is T3 Code.
- A T3 file that we change or remove needs a row in `combraton/docs/SEAMS.md`, in the same commit.
- Why we decided things: `combraton/docs/decisions.md`. Old plans that no longer apply: `combraton/docs/archive/`.
- The `upstream` branch is T3 Code as released, without `.repos`. Do not commit to it by hand. Use `combraton/scripts/import-upstream.sh <tag>`.

## Install and build

Needs Node 26.14.0 and pnpm 12.26.0.

```sh
pnpm install
pnpm exec vp run --filter t3 build   # the server, with the web app inside it
T3CODE_TELEMETRY_ENABLED=false COMBRATON_HOME=<new folder> node apps/server/dist/bin.mjs serve --port <free port>
```

Do not use the root script `build` (`pnpm build`): it also builds T3's websites and other apps, which is more than we ship.

Combraton keeps its data in `~/.combraton` and serves on port 4773. `COMBRATON_HOME` or `--base-dir` moves the data. It never reads `T3CODE_HOME` and it refuses any folder inside `~/.t3`, so it can run beside an installed T3 Code. Other settings keep T3's names, such as `T3CODE_PORT`.

## Check your work

```sh
pnpm combraton:check                    # seams, direction of imports, READMEs, doc comments, file length
pnpm run check:changed origin/upstream  # format, types, lint, unused code and tests of what we changed
```

The first one also runs before every commit. GitHub runs both (`.github/workflows/combraton.yml`). A function of ours has at most 50 lines, and the linter says so. What each check asks for is in `combraton/scripts/README.md`.

Two more need a build first: `node combraton/scripts/check-name.ts` fails where the app still says T3 Code, and `node combraton/scripts/check-data-folder.ts` fails if anything it tries reaches `.t3`.

## Traps

- Never stop processes by name or pattern (`pkill`, `killall`, `pgrep | kill`). Other servers and agents run on the same machine. Stop only a process whose number you saved when you started it.
- Never touch `~/.t3`, which holds the real data of an installed T3 Code. For tests set `COMBRATON_HOME` to a new folder, so `~/.combraton` stays clean too. `vp run dev` uses the worktree's own `.combraton`, or `~/.combraton/dev` outside a worktree.
- The server still sends anonymous usage data to T3. Until we remove that, always start it with `T3CODE_TELEMETRY_ENABLED=false`.
- Read `combraton/docs/upstream-AGENTS.md` before changing T3's files. Its paths start at the repository root. It mentions `.repos`: we do not carry that folder, so those lines do not apply.
