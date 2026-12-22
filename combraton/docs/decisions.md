# Decisions

## 22 December 2026: we build on T3 Code v0.1.17

T3 Code is an MIT licensed app that already runs coding agents: the chat, the agent providers, the web and desktop apps. Building on it lets our work go into what is new in Combraton instead of into rebuilding all of that. v0.1.17 is the release we start from.

## 22 December 2026: we import T3 Code without `.repos`

`.repos` holds copies of other projects that T3 keeps as reading material. The server and web app build without it, and in v0.1.17 it is almost half of the size and over two thirds of the files of the checked out tree. Each T3 release is one commit on the `upstream` branch, without that folder.

## 22 December 2026: Combraton no longer waits for PIO and CBR

The old rule said that building Combraton starts only after PIO and CBR are released. That rule is replaced: we build Combraton now. The old plan is kept in `combraton/docs/archive/`.

## 22 December 2026: our checks read code with the TypeScript 6 parser

`combraton/scripts` depends on `typescript-legacy` (TypeScript 6 under another name), which T3's own scripts already use, and on `vite-plus`, T3's test runner. TypeScript 7 no longer offers the parser to programs, and reading imports and comments from a real syntax tree is safer than searching the text.

## 22 December 2026: Combraton shares nothing with a T3 Code on the same computer

A person may run both. So our data is in `~/.combraton`, we never read `T3CODE_HOME` and refuse any data folder inside `~/.t3`, and the port (4773), the background service and the sign in cookie have our own names. The other `T3CODE_*` settings keep their names, because renaming them would touch many T3 files and gain little.
