# Decisions

## 22 December 2026: we build on T3 Code v0.1.17

T3 Code is an MIT licensed app that already runs coding agents: the chat, the agent providers, the web and desktop apps. Building on it lets our work go into what is new in Combraton instead of into rebuilding all of that. v0.1.17 is the release we start from.

## 22 December 2026: we import T3 Code without `.repos`

`.repos` holds copies of other projects that T3 keeps as reading material. The server and web app build without it, and in v0.1.17 it is almost half of the size and over two thirds of the files of the checked out tree. Each T3 release is one commit on the `upstream` branch, without that folder.

## 22 December 2026: Combraton no longer waits for PIO and CBR

The old rule said that building Combraton starts only after PIO and CBR are released. That rule is replaced: we build Combraton now. The old plan is kept in `combraton/docs/archive/`.

## 22 December 2026: our checks read code with the TypeScript 6 parser

`combraton/scripts` depends on `typescript-legacy` (TypeScript 6 under another name), which T3's own scripts already use, and on `vite-plus`, T3's test runner. TypeScript 7 no longer offers the parser to programs, and reading imports and comments from a real syntax tree is safer than searching the text.

## 22 December 2026: Combraton stays out of the way of a T3 Code on the same computer

A person may run both. So our data is in `~/.combraton`, we never read `T3CODE_HOME` and refuse any path into `~/.t3` that a flag or a setting gives us (`packages/shared/src/t3DataFolder.ts` decides; the npm launcher holds a copy), and the port (4773), the background service and the sign in cookie have our own names. A saved setting is never changed: an agent whose home folder is inside `.t3` shows that reason and is not started, and we read nothing from that folder. A terminal keeps the person's own variables, also one that leads into `~/.t3`: this is meant, because what they type there is their own command. The other `T3CODE_*` settings keep their names, because renaming them would touch many T3 files and gain little.

Tailscale Serve uses port 8443, because T3 Code uses 443. Two things are still shared. The AppArmor profile that `sudo t3 browser setup` writes holds the same rule in both apps, and two profiles under two names would claim the same program. The managed policy is read from T3 Code's system paths and registry key: Combraton never writes it, and what an administrator forbids T3 Code is then forbidden here too. The desktop app, which we do not build yet, still starts Tailscale Serve on 443.

## 22 December 2026: the name goes on while the app is built

T3 Code's trademark rules ask a fork to use its own name and logo. About 240 of T3's files and its 11 translation files say "T3 Code". Editing them would make every update of T3 a long merge, so a small build plugin in `combraton/brand/` renames the text while the web app and the server are bundled. Phrases such as "T3 server" and command hints such as `t3 pair` are renamed too: they would point people at another app. The cost is that a dev server still shows T3's name.

The name also goes to providers that ask who is calling. Codex is told the client is Combraton, not T3 Code, which may change the models it offers.

## 23 December 2026: Combraton contacts no server of the T3 team

T3 Code sends usage reports, looks for its updates, takes feedback and offers accounts on its own servers and pages. None of that is ours, so it is switched off where it starts: the analytics layer sends nothing, the install, update, feedback and triage commands are not offered, and T3 Connect is refused by a policy layer of ours (`apps/server/src/combraton/noT3Connect.ts`). Code of T3 that nothing can reach stays, so their releases stay easy to bring in. `combraton/scripts/check-hosts.ts` fails a build that holds one of their addresses. Builds use the local build cache only.

The list of models is still a file on GitHub, now in our repository. While the app is not on the `main` branch there, the file is not found and the copy inside the build is used.

We have no releases, so Combraton installs nothing on another computer.

## 23 December 2026: our own rules, two skills, and notes on T3's pages

`AGENTS.md`, the root documents and the skills in `.agents/skills/` describe Combraton. We keep two skills, to run the app and to take a T3 release. T3's five skills are removed: they served the T3 team, the phone apps or a data folder that is not ours. T3's pages in `docs/` stay, so that updates stay easy. A note at the top of their index and of the pages that would mislead says what differs.
