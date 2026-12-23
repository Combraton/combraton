---
name: take-a-t3-update
description: Move Combraton to a newer T3 Code release. Import it on the upstream branch, merge it, go through SEAMS.md row by row, run the checks and look at the app. Use when asked to update or upgrade T3 Code.
---

# Take a T3 Code update

We update on purpose, one release at a time. Do the whole list. A merge without conflicts can still lose
one of our changes.

## Import and merge

```sh
git fetch origin
git switch --no-track -c t3-<version> origin/main
git fetch origin upstream:upstream               # our local upstream branch, up to date
combraton/scripts/import-upstream.sh v<version>  # one commit on upstream, without .repos
git log --oneline -2 upstream
git merge upstream
```

For each conflict, find the file's row in [SEAMS.md](../../../combraton/docs/SEAMS.md). Its last column says
how to do our change again. A file that we removed and T3 changed stays removed (`git rm`). For
`pnpm-lock.yaml`, take T3's and then run `pnpm install`.

If there was a conflict, commit the merge with `git commit`. If there was none, git has already committed it
without our hook: run `pnpm combraton:check` now. Either way the checks compare with the new release, so a
complaint is real.

Right after the merge is committed, give it a name. The commands below use it, also after later commits.

```sh
git tag --force t3-merge
```

## Delete what T3 added

New files of T3 merge in without a conflict and no check names them. List them, and remove any that serve
only the T3 team:

```sh
git diff --name-only --diff-filter=A t3-merge^1 t3-merge -- .github .agents .cursor .macroscope skills packaging \
  apps/server/src/triage apps/server/src/feedback apps/server/src/mcp/toolkits/feedback scripts
```

A new file in `.github/workflows/` would run on our GitHub. Delete it. Each file that you delete needs a row
in `SEAMS.md`, unless the row of its folder covers it.

## Go through SEAMS.md row by row

Not only the files with conflicts. For each row ask: does T3 now do this in a second place? Look for:

```sh
git diff t3-merge^1 t3-merge -- apps packages scripts | grep -n -E "t3\.codes|t3\.chat|pingdotgg|T3CODE_HOME|\.t3\b"
git diff t3-merge^1 t3-merge -- apps/server/src/binCli.ts apps/server/src/cli   # new commands
```

A new address of the T3 team, a new path into `~/.t3`, a new command that needs a release or a new place
that reports to T3 needs the same answer as the old ones. See [decisions.md](../../../combraton/docs/decisions.md).

## Write down the new release

Search for the old version number and change it, for example in `combraton/brand/credit.ts`, `README.md`,
`AGENTS.md` and `combraton/docs/design.md`. Leave the lines that record a past decision or say which release
something was tested on.

```sh
git grep -nIF "<old version>" -- . ':!pnpm-lock.yaml' ':!combraton/docs/archive'
```

Copy T3's new `AGENTS.md` over `combraton/docs/upstream-AGENTS.md` with
`git show upstream:AGENTS.md > combraton/docs/upstream-AGENTS.md`. Add the decision to take the update to
`decisions.md`.

## Check

```sh
pnpm install
pnpm combraton:check
pnpm run check:changed upstream
pnpm exec vp test run apps/server/src/combraton
pnpm exec vp run --filter './combraton/*' test
pnpm exec vp run --filter combraton build
node combraton/scripts/check-name.ts
node combraton/scripts/check-hosts.ts
node combraton/scripts/check-data-folder.ts
node combraton/scripts/check-no-connect.ts
```

## Look by hand

Start the built app as [run-combraton](../run-combraton/SKILL.md) says. Check:

- The name and mark: sidebar, sign in page, welcome page, Settings and About with the credit line.
- Nothing offers an update, feedback, triage, T3 Connect or a phone app.
- `node apps/server/dist/bin.mjs --help` shows no new command that must not be there.
- Switch the language to German and look at one settings page.
- A chat with the test agent works from start to end.

## Hand it over

The pull request needs the `upstream` branch on GitHub, because the checks compare with it. Push it with a
normal `git push origin upstream`, never with force, and only when you were asked to publish your work.

Merge the pull request with a merge commit. Never squash or rebase it: git must remember which T3 release we
hold. When the update is merged, remove the name:

```sh
git tag --delete t3-merge
```
