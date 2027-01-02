# How we make a release

A release is a tag on `main`, such as `v0.1.0`, and a page on GitHub with the Mac app. Everything is done by hand, on a
Mac with an Apple chip. Pushing a tag starts nothing.

## The numbers

- **Ours** is `PRODUCT_VERSION` in [`combraton/brand/product.ts`](../brand/product.ts), and only there. The settings,
  `--version` and the Mac app show it. Right after a release, `main` gets the next number with `-dev`, such as
  `0.1.1-dev`, so that nobody takes a build of today for the release.
- **That of T3 Code** is `UPSTREAM_VERSION` in the same file. It changes only when we
  [take a newer T3 Code](../../.agents/skills/take-a-t3-update/SKILL.md).
- The `package.json` files of T3 Code keep the number that they came with. Nobody sees it in a built app.

## The list

1. **Everything is in `main`, and its checks are green.** Nothing open that loses somebody's work.
2. **The number.** Take `-dev` away in `product.ts`.
3. **The texts.** [CHANGELOG.md](../../CHANGELOG.md) gets the version, the day, and what is new in the words of a person who
   uses it, with what to know before updating. In the README: the link and the name of the download, **Status** with what
   was tried by hand and when, and the known limits. Look at the pictures too. They show only made up data.
4. **The numbers.** Measure as [METRICS.md](METRICS.md) says, this version beside the one before. What got worse stands
   there too, with the cause or "cause not known".
5. **Build the download** from a clean copy of the commit that will get the tag:

   ```sh
   pnpm install
   node combraton/scripts/build-desktop-app.ts --dmg
   ```

   It leaves two files in `release/download/`: `Combraton-<version>-mac-arm64.dmg` and the same name with `.sha256`.
   Each good build replaces this whole folder, so first put the files of an older release somewhere else if you want to
   keep them.

   The script refuses when the app names your home folder or your drive, in a file or in the target of a link. It does
   not look into compressed files, and it does not find your name where it stands without the path. The path of the
   temporary folder ends up in the app, so `TMPDIR` must not hold a name. The usual one of macOS does not.

   Never call a file of a release `SHA256SUMS`: the app looks for that name when it sets up another computer, and would
   take our list for one of archives that we do not publish.

6. **Look at the app before anybody else does.**
   - `codesign --verify --deep --strict --verbose=2 Combraton.app` says "valid on disk".
   - No name, mail address or key of the person who built it is inside, also not in `app.asar`. The script looks only for
     the folders.
   - Start it with an empty data folder, and then with a copy of real data from the version before.
   - Download it with a browser, so that macOS treats it as it will for others, and open it as
     [mac-app.md](mac-app.md) says.
7. **Tag and publish.** The person who owns the repository says yes first. A published release cannot be taken back from
   those who have it.

   ```sh
   git tag -a v0.1.0 -m "Combraton 0.1.0"
   git push origin v0.1.0
   gh release create v0.1.0 --draft --prerelease --title "Combraton 0.1.0" --notes-file notes.md <the two files>
   ```

   Read the draft on GitHub, then publish it there. The links of the README work from then on.

8. **Afterwards.** Press the link in the README once. Set `PRODUCT_VERSION` to the next number with `-dev` in a small
   pull request of its own.

## Good to know

- **No older app looks for our releases by itself.** The app has no update feed, asks npm for nothing, and offers no
  `update` command. So a release reaches people only when they download it.
- **Our package on npm is not part of a release.** `combraton` 0.0.1 there only says how to start. When the app itself is
  published there, `NPM_PACKAGE_PUBLISHED` in `packages/shared/src/cliRelease.ts` changes too. Read what depends on it
  first.
- **T3 Code has tags with the same form,** such as `v0.1.17`. Never fetch its tags into this repository.
  `combraton/scripts/import-upstream.sh` does not.
- **Something is wrong with a release?** Say so at the top of its page, mend it, and make the next one. Do not put other
  files under a number that people already have.
