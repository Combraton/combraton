# Combraton in numbers

Every release stands here beside the one before it. What got worse is said as plainly as what got better.

## 0.1.0 beside the beta of 28 December 2026

Measured on 2 January 2027. The beta is commit `e47f3efb`. It was never a download, so we built it again that day, on the
same Mac and in the same way.

**In short:** 0.1.0 does much more and is about as large. It opens a workflow as fast as the beta. It starts a little
slower, and our tests take longer.

| What                                   | Beta                          | 0.1.0              | Better or worse                     |
| -------------------------------------- | ----------------------------- | ------------------ | ----------------------------------- |
| Mac app, installed                     | 618.1 MB                      | 619.3 MB           | A little larger: new code           |
| Mac app, the download                  | There was none                | 246.5 MB           | Packed the same way, both are alike |
| First start, work for the processor    | 4.5 s                         | 5.0 s              | **Worse**, cause not known          |
| Later start, work for the processor    | 2.4 s                         | 2.5 s              | **A little worse**, cause not known |
| Memory at rest                         | 303, 323, 326 MB              | 324, 325, 327 MB   | The same                            |
| Open a workflow of 7 steps             | 1.07, 1.14, 1.07 s            | 1.09, 1.08, 1.12 s | The same                            |
| Open a workflow of 12 steps            | 1.00, 1.14, 1.05 s            | 1.08, 1.13, 1.11 s | The same                            |
| Open a workflow of 20 steps            | Not possible, 12 was the most | 1.05, 1.19, 1.07 s | New, and as fast as 12              |
| Our own tests that pass, on Linux      | 3,643                         | 5,087              | Better: 1,444 more                  |
| Our own tests that pass, on Windows    | 4,366                         | 6,097              | Better: 1,731 more                  |
| Tests that click through the built app | 22                            | 31                 | Better: 9 more                      |
| Time of our own tests on Linux         | 2 min 24 s                    | 4 min 43 s         | **Worse**: more tests               |
| Time of the clicks                     | 4 min 53 s                    | 7 min 58 s         | **Worse**: more clicks              |
| Time until all 21 checks are done      | 13 min                        | 10 min             | Chance: GitHub's machines differ    |
| Our code, without tests                | 78,000 lines                  | 115,000 lines      | More to look after                  |
| Our tests and what they need           | 81,000 lines                  | 129,000 lines      |                                     |
| Packages that we take from others      | 2,003                         | 2,003              | The same                            |

## What these numbers do not tell

- **The times are only good for comparing the two.** The Mac was busy with other work: its load was between 14 and 33,
  on 10 cores. On a calm Mac everything is faster. The one round that we have from a calmer hour (load 5 to 7) opened the
  workflows in 0.57 to 0.80 seconds.
- **How long a start takes on the clock** jumped between 1 and 18 seconds under that load, so it says little. In calmer minutes the beta needed 1.9 to 3.9 seconds for a first start and 1.1 to 1.2 for a later one (load 5),
  and 0.1.0 needed 2.5 to 4.6 and 1.5 to 2.2 (load 7). We do not know how much of that gap is the load.
- **The times on GitHub are one run each,** and its machines differ: the same 31 clicks took between 4.6 and 7 minutes in
  three runs. The time of a check holds the preparation too.
- **They come from one kind of computer.** Nothing was measured on Windows, on Linux, or on an older Mac.
- **The workflows were made up.** Real ones hold long texts, and we did not measure a project with months of work in it.
- **They do not say whether the agents do good work.**

## The try with real agents

On 31 December 2026 we took one small project from the goal to the merge, with Claude Code (Claude Haiku 5.5) and Codex
(GPT-6 Luna). It was done once, so it is an example and not an average.

| What              | Number                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| Time              | 22 minutes, with the time in which a person read and clicked                                      |
| Turns of agents   | 13                                                                                                |
| Money             | About 0.20 US dollars for Claude at list price. Codex names no price. Both ran over subscriptions |
| Drawing           | 5 steps, drawn in 43 seconds                                                                      |
| Result            | 4 files merged, and the 4 tests of the project pass                                               |
| Faults in the app | 12 found, 11 mended since then. The mended ones were not tried with real agents again             |

There is no such try of the beta to compare it with.

## How it was measured

The same way for both versions, in turns, on a Mac with an M4 chip, 24 GB of memory, macOS 26.3.1 and Node 26.14. Each
server had its own empty data folder, and no real agent ran.

- **Size:** the bytes of all files in the app, added up, and the size of the `.dmg`. A MB here is a million bytes. To
  compare the downloads, we packed the beta's app and ours with the same command: 270.1 and 270.7 MB.
- **Start:** from the start of the server until its first page is there. "First" has an empty data folder, "later" has the
  one from before. The table shows the time that the processor worked for it, as `ps` counts it, because that depends
  less on the load. It is the middle of six starts, and which version went first changed each time.
  - First, beta: 4.45, 4.49, 4.50, 4.52, 4.62, 4.77 s. 0.1.0: 2.28, 4.61, 4.97, 5.01, 5.02, 5.03 s.
  - Later, beta: 1.29, 2.30, 2.31, 2.48, 2.62, 2.64 s. 0.1.0: 2.20, 2.26, 2.42, 2.53, 2.55, 2.64 s.
  - The processor has fast and slow cores, which explains the two values that stand apart. So we also counted the
    instructions of three starts each, with `/usr/bin/time -l`. 0.1.0 needs about 1 % more for a first start and 5 % more
    for a later one.
- **Memory:** what `ps` shows for the server and all that it started, one minute after the first page, three times, at a
  load of 5 to 8. A MB here is 1,024 × 1,024 bytes. Under a high load macOS packs resting memory together, so those
  rounds do not count.
- **Opening a workflow:** in Chromium without a window, 1440 × 900. From going to the address in a new tab until every
  card of the drawing is there, three times.
- **Tests and their time:** from the public runs on GitHub of
  [the beta](https://github.com/Combraton/combraton/actions/runs/52156020714) and
  [0.1.0](https://github.com/Combraton/combraton/actions/runs/53249116685). "Our own tests" are the checks with that name.
  The tests of T3 Code run in other checks and are not in these numbers. Those of 0.1.0 were counted at commit
  `38001e62`. The last commits before the release changed a few tests, and we did not count again.
- **Lines:** the code in `combraton/` and in the two `src/combraton/` folders of the server and the web app, with empty
  lines and comments.
- **Packages:** the entries in `pnpm-lock.yaml`, also those that are only needed for building.
