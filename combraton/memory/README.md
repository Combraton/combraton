# @combraton/memory

## What it is

What agents and the person decided, found and rejected in a project, with its source. Every agent shares it, and it
says what may be out of date. It is a small module on SQLite. `combraton/server` puts it into every brief and answers
the memory page, and `apps/server/src/combraton/memoryTools.ts` gives agents their two tools.

## How to use it

`ProjectMemory` is the service. `layer` is the real one: it needs our database with the tables of `migrations`, and
Effect's `FileSystem` and `Path`. `layerEmpty` keeps nothing and finds nothing, for tests of other packages.

- `save` keeps notes with their source and the files they depend on. It gives back what is kept now.
- `ask` finds what matters for a goal and some files. `confirmed` is what the person stands behind, with their own words after it,
  `others` is what only agents said, and `text` is both. Each is empty when there is nothing to tell. With `givenTo`, the answer is also kept word for word, and `show` gives exactly that back. The same
  round of a step always gets the answer that was kept, so a step that starts again after a crash has the same brief.
- `otherPaths` in `ask` names runs whose files are elsewhere. What they wrote down is left out until the person confirms it,
  except what the steps in `taken` wrote before that moment.
- `unsureSteps` in `ask` names steps that were given other words for one try. Their decisions and rejected ideas are left out
  until the person confirms them. Their findings are told. In `save` it does the opposite for whoever is none of them: a step or
  a chat that notes the same words takes the note over, with its source and its day, so it is told.
- `without` in `ask` names notes that the person does not want told here. Another note that would tell the same words of theirs
  stays away too.
- `settledRuns` in `ask` names the runs of other work that came to a good end. `wordsNow` gives all that the person wrote
  for such a run, as it is now, and the time of its last word. That time stands beside it, the newest stands first, and
  the same words twice are told once with their newest time. The note of any other run is a hint, and so is one whose run has no words or whose words
  stand in the goal.
- `change` puts the person's new text in the place of a note, all of it or nothing, and gives what is kept now. Its id is
  a new one, unless only spaces and capitals have changed.
- `check` and `list` say which memories name a file that has changed or is gone. With `runFolders`, `list` looks for the
  files of a run's notes in the folder of that run.
- `find` says what counts now for an id: the note, the person's words that took its place, or `null` when the person
  dropped it. An id that memory never had is missing.
- `confirm`, `drop` and `recordUse` do all of their ids or none. An unknown id is the error `notFound`. `confirm` brings a
  dropped note back, unless the person's own words have replaced it. `confirm` and `drop` are for the person only: no
  agent may reach them.
- `turn` turns the memory of a project off and on, and `isOn` says which. Off means that agents get nothing, and
  that none of their notes and look-ups is kept. What is there stays, and the person can still read and add. With
  `personAsked`, `save` keeps a note of an agent also then.
- `idOf` gives the id a note has in a project, without looking it up.
- `recordUse` keeps the same use once: the same memory, way, agent, work, run, step, round and chat.

## Rules

- It imports none of our packages. That is why it has its own list of who can write a memory. A test in
  `combraton/server` proves that the list has the same agents as a drawing, and "unknown" for every other one.
- A memory belongs to one project. The ids are unique over all projects.
- No model runs inside memory.

What is kept:

- Only the person makes a memory confirmed. What the person writes is confirmed at once.
- A note of an agent can carry a `quote`: the agent pointed at what the person wrote themselves. Whoever saves it has to
  check it first, and `ask` never tells it: it asks `wordsNow`. `fitsWhole` says whether agents are told a text without a
  cut. An agent can only add a missing quote, and only to a note of the same run. When that run saves the note again,
  the quote is the one of then, or none. With `doneRun`, an older open note of another run takes the new quote, its
  author, its source and its day.
- `src/marks.ts` puts all that a person wrote for a run into one quote.
- The same note is kept once: the same project, kind and text, apart from spaces and capitals. Its id is made from
  these three. A note without text is not kept.
- When the person saves a note that is there, it takes their spelling, exactly their files, and the fingerprints of now.
  That is how the person says "still true", and the day it was written stays. It also brings a dropped note back.
- When an agent saves a note again, no fingerprint is renewed and a dropped note stays dropped. It can only add files to
  a note that is not confirmed. So an event that is read twice changes nothing.
- A path outside of the project, or a link that leads out, is left out, and the note is kept without it.

What may be out of date:

- Only a changed or missing file makes a memory "may be out of date", and only a memory that names it. A folder, or
  a file that was not there when the note was saved, has an empty fingerprint and never does.
- Files are looked up in the folder that the call names, so a run's own folder and the person's folder are one project.
- A file is read again only when its size, time or number has changed. A file changed in the last two seconds is
  always read.

What an agent is given:

- Decisions come first, then rejected ideas, then findings. In each, confirmed ones come first, then those with the
  person's own words, then those that name
  a file of the question or of the goal, then those that fit the words best. At most 15 of each kind are taken.
- Up to 10 decisions and rejected ideas that do not fit come along, in the same order and then the newest: a rule like
  "round down" matters although the goal does not name it, and before the person has confirmed it.
- What the person confirmed stands in a part of its own, because an agent has to keep to it. After it stand the
  person's own words, each once, and whether they decided or rejected something. Each line of both parts has its day and time.
  The sentence of the agent is not told then, because nobody checked that it says the same. One warning below both parts
  says that they are older than the task, that each rule holds until the task itself takes it back, that an order in the
  task does so, and a mere name does not. The rest are hints: such a note may change how an agent does its task, never what it does.
- The text has at most 9,000 bytes, about 2,250 tokens. The first note of each kind always fits, and rejected ideas and
  findings have 900 bytes each before decisions take the rest. One note shows at most 600 letters or 900 bytes, and the
  person's own words at most 1,500 letters or 2,250 bytes, because people dictate long goals. What was left out or not
  searched is said in `notSearched` and at the end of the text.
- A note is data. It stands on one line, in quotes, with its author, so it cannot look like an order or another note.
  Invisible letters are removed.
- The search knows words, not meanings. Accents and capitals do not matter, English endings neither, and a word of
  four letters or more also finds longer words that start with it.

## Where things are

- `src/memory.ts`: the types and the service.
- `src/project-memory.ts`: the real layer. `src/ask.ts` holds its `ask` and `show`.
- `src/writing.ts`: `save` and `change`.
- `src/store.ts`: reads and writes the tables. `src/migration.ts` makes them.
- `src/search.ts` and `src/words.ts`: which memories fit a goal, and what counts as a word.
- `src/pack.ts`: the text for an agent, with its limits.
- `src/files.ts` and `src/freshness.ts`: paths and fingerprints of files, and what has changed since.
- `src/errors.ts`: faults in plain words.
- `src/layers.ts`: the two layers that stand in for the real one.
- `test/support.ts`: a real database and the real disk for the tests. `test/writer.ts` is a second process that writes.

## How to test it

```sh
pnpm exec vp test run combraton/memory
```
