# Combraton as an app on your Mac

The app needs a Mac with an Apple chip and macOS 13 or newer, [Git](https://git-scm.com) and a coding agent such as
Claude Code or Codex.

## Download it

1. Download the `.dmg` file of the newest version from the [releases](https://github.com/Combraton/combraton/releases).
2. Open it, and drag Combraton into **Applications**.
3. Open Combraton. macOS refuses the first time.

### Why macOS refuses, and how to open it

Apple checks the apps of developers who have an account with Apple. We have none yet, so Apple has not checked this app,
and macOS does not know who made it. We signed it only in a way that shows whether the app was changed after we
built it. Open it only if you trust this repository and this download.

This is [Apple's own way](https://support.apple.com/guide/mac-help/mh40616/mac):

1. Try to open Combraton once, and close the message.
2. Open **System Settings**, then **Privacy & Security**, and scroll down to **Security**.
3. Click **Open Anyway**. The button is there for about an hour after step 1.
4. Confirm with your password. The first start can take half a minute. Later ones are faster.

You do this once for each version. Switch off nothing else for it. If a page tells you to type a command that turns off
a protection of macOS, do not do it for Combraton.

### Is the download whole?

Beside the `.dmg` file of each release is a `.sha256` file. In the folder with both, this says "OK":

```sh
shasum -a 256 --check Combraton-0.1.0-mac-arm64.dmg.sha256
```

It shows that nothing was lost or changed on the way from GitHub to you. It does not show who made the file.

### Update it

The app does not update itself and does not say when a newer version is there.

1. Quit the app: **Combraton**, then **Quit Combraton** in the menu bar. Closing the window is not enough.
2. Make a copy of the folder `~/.combraton`. A copy made while the app runs can be broken.
3. Put the newer app in the place of the old one, and open it.

## Use it

The app has the same chats and drawings as `pnpm combraton` and keeps them in the same place, so use one of the two
at a time.

- **Closing the window stops nothing.** Click Combraton in the Dock to come back.
- **Quitting stops the runs.** When runs are at work, the app asks once: "1 run is at work. Quitting stops
  it. When you open Combraton again, it goes on or asks you to continue." For more runs: "2 runs are at work.
  Quitting stops them. When you open Combraton again, they go on or ask you to continue."
- **It can tell you when a run needs you.** Choose **Tell me when it needs me** at a run, or set it in
  **Settings**, **General**. A message names the project, not the work or what an agent wrote. The number on
  the Dock icon shows what waits, with or without messages. We have not seen whether macOS shows the messages
  of an app that Apple has not signed. With a browser window and the app open at the same time, one question
  gives two messages: that stays, because macOS may not show the app's message at all, and two messages are
  better than none.
- **A `combraton://work/…` link opens that run.** A link starts, answers and allows nothing.

## Build it yourself

You need what [the README](../../README.md#build-it-from-the-source) names for the source, and also
[Rust](https://rustup.rs) and Apple's command line tools (`xcode-select --install`). Stop Combraton before you build.

```sh
pnpm install
pnpm combraton:desktop
```

The command ends by saying where `Combraton.app` is.
