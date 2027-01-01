---
name: take-a-t3-update
description: Move Combraton to a newer T3 Code release. Import it, give it our name, merge it, go through SEAMS.md row by row, run the checks and look at the app. Use when asked to update or upgrade T3 Code.
---

# Take a T3 Code update

We update on purpose, one release at a time. Do the whole list. A merge without conflicts can still lose
one of our changes.

## Import and merge

```sh
git fetch origin
git switch --no-track -c t3-<version> origin/main
pnpm install                                       # the next scripts need it
git fetch origin upstream:upstream upstream-renamed:upstream-renamed   # our local copies, up to date
node combraton/upstream/record-release.ts          # adds a commit only when "Left out" or a rule changed
git merge upstream-renamed                         # merge that commit alone, before the new release
combraton/scripts/import-upstream.sh v<version>    # one commit on upstream, without .repos
node combraton/upstream/record-release.ts          # the same release with our name, on upstream-renamed
git log --oneline -2 upstream-renamed
git merge upstream-renamed
```

The first merge matters. Without it git merges what we deleted together with T3's news, and takes files of
ours for moved files of T3. Should it do so even here, keep our file: `git add <file>`, `git commit`, and only
then import. If the `git fetch` of the two branches is rejected because yours is ahead, as at a second try, go on.

Never merge `upstream`: T3's name is still in it. If `record-release.ts` stops, it says which text or file its
rules cannot handle. [Its README](../../../combraton/upstream/README.md) says how to change a rule. If it names a
row that leaves out nothing any more, correct that row in `SEAMS.md`.

Many conflicts are in the translations (22 of 114 on a trial of 25 December 2026). Take T3's files whole and
put our few sentences back:

```sh
git checkout upstream-renamed -- apps/web/src/i18n/translations apps/desktop/src/i18n/translations
```

After the other conflicts are solved, run `pnpm run i18n:generate` in `apps/web` and in `apps/desktop`, then
`pnpm exec vp fmt apps/*/src/i18n/translations`. `git diff HEAD` shows which of our sentences are English again
in the other languages. Copy those translations from `git show HEAD:<file>`.

For each other conflict, find the file's row in [SEAMS.md](../../../combraton/docs/SEAMS.md). Its last column
says how to do our change again. A file that we removed and T3 changed stays removed (`git rm`). For
`pnpm-lock.yaml`, take T3's and then run `pnpm install`.

Look for modules that are gone, not only for conflicts. An import of ours from a module that T3 removed or
moved stops the build, and git says nothing; the type check names it. T3 may drop
`packages/contracts/src/index.ts` and offer each file on its own. Then, in place of our line in that file, give
`"./combraton": "./src/combraton.ts"` a line in the `exports` of its `package.json`, and run:

```sh
node combraton/scripts/split-contracts-imports.ts      # our folders; other files go in as arguments
pnpm exec vp fmt combraton apps/*/src/combraton
```

If there was a conflict, commit the merge with `git commit`. If there was none, git has already committed it
without our hook: run `pnpm combraton:check` now. Either way the checks compare with the new release, so a
complaint is real.

Right after the merge is committed, give it a name. The commands below use it, also after later commits.

```sh
git tag --force t3-merge
```

## Delete what T3 added

What the table "Left out" in `SEAMS.md` names never arrives. A new file that no row covers does. List them, and
remove any that serve only the T3 team or a phone app. Look at each new picture too: a mark of T3 in it is
something no check can see.

```sh
git diff --name-only --diff-filter=A t3-merge^1 t3-merge -- .github .agents .cursor .macroscope skills packaging \
  apps/server/src/triage apps/server/src/feedback apps/server/src/mcp/toolkits/feedback scripts assets
```

A new file in `.github/workflows/` would run on our GitHub. Delete it. Each file that you delete needs a row
under "Left out", unless the row of its folder covers it. After new rows, commit the deletions and the rows
first. Then record the release again and merge that commit alone, with `node combraton/upstream/record-release.ts`
and `git merge upstream-renamed`.

## Go through SEAMS.md row by row

Not only the files with conflicts. For each row ask: does T3 now do this in a second place? Look for:

```sh
git diff t3-merge^1 t3-merge -- apps packages scripts | grep -n -E "combraton\.invalid|npx combraton|~/\.combraton"
git diff t3-merge^1 t3-merge -- apps/server/src/binCli.ts apps/server/src/cli   # new commands
```

The rename turned T3's addresses into `*.combraton.invalid`, which lead nowhere. A new one of them, a new command that needs a release or a new place
that reports to its makers needs the same answer as the old ones. See [decisions.md](../../../combraton/docs/decisions.md).

Read the new sentences on screen once. With our name in them, some may be untrue, for example about a price, a
company, a phone app or a service of T3.

## Write down the new release

Change `UPSTREAM_VERSION` in `combraton/brand/product.ts` first: the server picks with it which versions of each agent
fit. Then search for the old version number and change it, for example in `README.md`, `AGENTS.md` and
`combraton/docs/design.md`. Leave the lines that record a past decision or say which release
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
pnpm run check:changed upstream-renamed
pnpm exec vp test run apps/server/src/combraton
pnpm exec vp run --filter './combraton/*' test
pnpm exec vp run --filter combraton build
node combraton/scripts/check-hosts.ts
node combraton/scripts/check-data-folder.ts
node combraton/scripts/check-no-connect.ts
node combraton/scripts/check-npm.ts
pnpm combraton:clicks
```

## Look by hand

Start the built app as [run-combraton](../run-combraton/SKILL.md) says. Check:

- The name and mark: sidebar, sign in page, welcome page, Settings and About with the credit line.
- Nothing offers an update, feedback, triage, T3 Connect or a phone app.
- `node apps/server/dist/bin.mjs --help` shows no new command that must not be there.
- Switch the language to German and look at one settings page.
- A chat with the test agent works from start to end.

## Hand it over

The pull request needs `upstream-renamed` on GitHub, because the checks compare with it. Push both branches with
a normal `git push origin upstream upstream-renamed`, never with force, and only when you were asked to publish your work.

Merge the pull request with a merge commit. Never squash or rebase it: git must remember which T3 release we
hold. When the update is merged, remove the name:

```sh
git tag --delete t3-merge
```
