# @combraton/upstream

## What it is

A script that gives a T3 Code release our name before we merge it. A release goes in, and the same files come out
without what we leave out and with Combraton where T3's name was: in paths, code, texts and translations. Then a merge shows only what T3 changed, not the name.

## How to use it

From the repository root, after `pnpm install`:

```sh
node combraton/upstream/record-release.ts    # every release that `upstream-renamed` lacks, one commit each
node combraton/upstream/prepare.ts <commit>  # only print the id of the prepared tree
```

`upstream` holds T3's releases as they are. `upstream-renamed` holds the same releases after the script. We merge
`upstream-renamed`, never `upstream`.

Start once, when our own tree gets the new name:

1. Prepare our own commit, and commit that tree on our branch.
2. Run `record-release.ts`.
3. Run `git merge -s ours --allow-unrelated-histories upstream-renamed`. Git now knows that we hold that release
   already. The two branches have no commit in common before that.

After that, for each release, follow the
[take-a-t3-update skill](../../.agents/skills/take-a-t3-update/SKILL.md). It first runs `record-release.ts` and
merges what that adds alone, so that new "Left out" rows do not mix with T3's news. Then come `import-upstream.sh`,
`record-release.ts` and `git merge upstream-renamed`.

If you change a rule or leave out more, prepare our own tree again and commit it. Then run `record-release.ts`: it
sees that the last release now comes out different and adds it once more. Merge that before the next release, so
both sides have the same names.

A rule that changed too much needs no more than that: our own tree has no T3 name left to find, and the merge puts
T3's word back.

## Rules

- What we leave out is the table "Left out" in `combraton/docs/SEAMS.md`, and only that. `check-seams` reads the same
  one. `record-release.ts` names the rows that leave out nothing any more.
- The same commit, table and rules always give the same tree, and a second run changes nothing.
- The rules run in order, from the longest name to the bare `T3`. A name on no exception gets ours.
- A name stays only if it is in `EXCEPTIONS`, with the reason.
- Nothing of the release is checked out or run. The script reads git's store and writes a new tree there.
- A changed file is formatted like the rest of T3's code. A file that was not formatted before stays so.
- A translation is stored under a hash of its English text, so its key moves with the text. The script stops when
  it cannot tell how a key was made.
- The script stops when two files would get the same path.
- It cannot see when T3 gives `t3` and `t3-code` different meanings: both become `combraton`. The tests find that.
- When our longer name makes the formatter break a line inside a sentence of the web app, the key of that sentence
  changes and its translations are lost. `pnpm run i18n:check` finds it: give the old translations the new key.
- `scripts/fixtures/desktop-launch/statev2.sqlite`, a database for a test of the desktop app, keeps T3's name
  inside. It is an old snapshot on purpose, and T3 asks never to make it again.
- It does not change pictures and other files that are not text, or the lockfile. Run `pnpm install` after a merge.

## Where things are

- `rules.ts`: the rules and the exceptions.
- `seams.ts`: reads `SEAMS.md`.
- `rename.ts`: applies them to a text or a path.
- `translations.ts`: moves the keys of the translations.
- `format.ts`: runs the formatter on the changed files.
- `tree.ts`: reads and writes trees in git.
- `prepare.ts`: all of it together, for one commit.
- `record-release.ts`: keeps `upstream-renamed`.

## How to test it

```sh
pnpm exec vp test run combraton/upstream
```
