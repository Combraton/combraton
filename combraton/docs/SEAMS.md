# Seams

This is every T3 Code file that we changed or removed, so that moving to a newer release does not silently lose our work. Files inside `combraton/` are ours and are not listed.

| Path         | Why                                                                                            | How to redo it after an update                                                |
| ------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `.gitignore` | Ignores `CLAUDE.local.md`, a personal notes file that must not be published.                   | Keep the new T3 file and add the line `CLAUDE.local.md` at its end.           |
| `AGENTS.md`  | Ours describes this repository. T3's is kept unchanged in `combraton/docs/upstream-AGENTS.md`. | Keep ours, and copy the new T3 file over `combraton/docs/upstream-AGENTS.md`. |
| `README.md`  | Ours describes Combraton and credits T3 Code.                                                  | Keep ours.                                                                    |
