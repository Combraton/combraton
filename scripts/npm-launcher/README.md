# Combraton

Run coding agents as a drawing you can read, change and check. Open source, on your own computer, with the agents you
already use, such as Claude Code or Codex.

> **Combraton is in beta. Use it at your own risk.** Agents change files and run commands on your computer. New chats
> start with full access and ask nothing, and a drawing does not ask before each command. Use it only in projects that
> you trust, commit your work first, and keep a backup of what you cannot lose.

## Start it

You need [Node](https://nodejs.org) 20.11 or newer, [Git](https://git-scm.com), and a coding agent with your own account.

```sh
npx combraton
```

1. The first start downloads the app for your computer from
   [our releases on GitHub](https://github.com/Combraton/combraton/releases), and compares its checksum. Later starts use
   that copy. The download has 165 to 200 MB. Unpacked, each version takes about 420 to 550 MB, and old versions stay until
   you delete them in `.combraton/runtime/versions`.
2. Your browser opens a page that asks you to sign in. Copy the full `pairingUrl:` address from the terminal and paste it
   into that browser tab.
3. Add a project folder and write your first message.

Press Ctrl+C in the terminal to stop it.

It runs on a Mac with an Apple chip and macOS 13.5 or newer (14 or newer for speech), on Linux with glibc (such as Ubuntu or Debian) and on Windows. Our automatic checks
start it on each of them. Nobody has used it by hand on Linux or Windows yet. The programs for Windows are not signed,
so Windows or a virus scanner may warn about them. For a Mac there is also
[an app to download](https://github.com/Combraton/combraton#start-it). For other computers,
[build it from the source](https://github.com/Combraton/combraton#build-it-from-the-source).

## Good to know

- Your data and the downloaded app are in the folder `.combraton` in your home folder. The Mac app uses the same folder, so
  use one of the two at a time.
- `npx combraton` takes the newest version, and asks before it installs one. Before you say yes, stop the app and make a
  copy of that folder, because an older version may not read what a newer one wrote. `npx combraton@<version>` stays with
  one version.
- We collect nothing. Your agents send your messages and code to their own makers, as they do without Combraton. The app
  asks public places for new versions of your agents, a list of models, and their prices.

[Guide](https://github.com/Combraton/combraton/blob/main/combraton/docs/guide.md) ·
[Known limits](https://github.com/Combraton/combraton#status) ·
[Report a problem](https://github.com/Combraton/combraton/issues)

## Licence

Our code has the MIT licence. The app that it downloads also holds parts of others with their own terms, among them the
Cursor SDK, the Claude Agent SDK and Node. The list is in the app under **Settings**, **About**, **Open source licenses**.
The licence of Node is in the downloaded folder, in `client/NODE-LICENSE.txt`.

Based on T3 Code v0.1.17 (MIT licence). Not made or endorsed by T3 Tools.
