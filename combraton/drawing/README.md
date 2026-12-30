# @combraton/drawing

## What it is

What a drawing is: its written format, its checker, and the shapes that the page and the server send to each other.
It is a package of its own because the page may import only this one of our packages.

## How to use it

```ts
import { checkWorkflow, rowsOf, type Workflow } from "@combraton/drawing";
import { applyWorkUpdate, calls, type WorkView } from "@combraton/drawing/views";
```

**Reading a file or an agent's answer:** give the text to `readWorkflowText`, which finds the drawing also between
other words, and what it found to `checkWorkflow`. That one refuses a field that the format does not have and names it, so nothing hidden can come with a drawing. Do not decode it with the `Workflow`
schema yourself, and do not send it to the server unchecked: a schema silently drops the fields it does not know.

**A screen that follows a piece of work:** start with `null` and give every answer of `watchWork` to
`applyWorkUpdate`. The first one is the whole work, the later ones only what changed. `applyWorkListUpdate` does the
same for the list in the sidebar.

**A run:** `checkWorkflow` says if the drawing is right, `problemsWithValues` if the person's answers fit into its
blanks. A run may start when neither list has a "mustFix". A "look" does not stop it, but show it. `fillBlanks` gives the drawing that runs. Never run one with a `{{blank}}` left.

**A blank in a command is run by a shell.** Whatever the person types there is carried out on their computer, so it is
not only a word in a sentence. The page must show the whole command, with the answer in it, before the run starts, and
again when an answer changes. A command that publishes, deploys, sends or deletes because of an answer is a "mustFix" of
rule 13. A task for an agent that seems to ask for this because of an answer is a "look": the person wrote it, and the
step does it without asking again. Show that sentence before the run starts.

**The person's answers:** save what `cleanAnswers` gives, which is without the invisible marks that come along with
copied text. `problemsWithValues` names the question when an answer still has a sign that nobody can see.

**An edit by hand:** `describeChange` says in one sentence what is different now, or `null` when the same will happen.
What no longer waits for a question, a check or a review comes first, over any number of steps (`src/change-waits.ts`), and
`describeLostGuards` gives these sentences alone, one for each question, check, review and loop.
`fixProblem` gives a mended drawing, or `null` when only the person can decide. Show its button only when it has one.

**An agent that draws:** `authorPrompt` is its whole text, `correctionPrompt` sends its drawing back with the problems.
Give `authorPrompt` only the agents that are ready. `changePrompt` asks for another drawing after a change in words.
`templatePrompt` asks for a template, and `instructionsForYourAgent` is the text that a person copies into any other agent.

**A template from a drawing that ran:** `proposeBlanks` finds what is fixed in it and could be a blank, such as a version,
a file or a command. The person picks, and `withBlanks` puts the picked ones in.

**A receipt:** `receiptText` is the whole receipt as plain text, to copy, in the order of its page. What is not proved comes from the server. The page gives it the result, and who says each open line.
`costLine` and `timeLine` are its sentences for cost and time.

**Text from agents and files:** `showSigns` writes out signs that hide or move letters, such as in a file name.
`oneLine` also puts the text on one line. `showSentence` is for a sentence and leaves the spaces of a language
alone. `showCommand` is for a command and keeps its lines.

`cleanText` is what the person wrote as it is saved, `cleanLine` the same on one line for what an agent wrote. Both
delete what nobody can see and leave what a language or an emoji needs.

`cleanerOf` takes keys, passwords and what names the person out of a text that others get. It hides too much rather than
too little: also mail addresses and what follows a `?` in an address. `keysHidden` takes out only keys and passwords,
with the same patterns, for a text that agents work from, such as the goal of a chat.

**The name of an agent** is in `agentNames`. The server and the page use this one list.

## Rules

- It imports none of our packages and nothing of Node, because it also runs in the browser.
- What goes over the wire is an Effect Schema with a type of the same name.
- Times are ISO texts, money is US dollars, and `null` means "known to be nothing".
- Every call between page and server is in `calls`, once. A new call is one line there. The wire and the rights follow
  from it, and the types then ask for a handler in `combraton/server`.
- Only a command that passed sets `proved`.
- A rule is one small function with its number and the sentence that agents read. No rule knows another.
- For rule 13, a question counts only when one of its answers ends the work. A step that a loop repeats has its question
  in the repeated part too. A review only reads, so rule 13 leaves it out.
- An input of 1 MB takes less than a second. `src/limits.test.ts` finds a pattern that is much too slow. A list with more than 100 entries is refused.
- Rule 13 reads commands and briefs as text. It finds "then deploy it" and lets "explain how we deploy" pass, but it
  cannot see what a script does. It is a guard, not a proof: pushing is switched off in a run's folder as well.
- A mended drawing never has a problem that it did not have before. `fixProblem` checks that itself.

## Where things are

- `src/workflow.ts`: the written format and `Template`.
- `src/read.ts`: rule 0, from an unknown input to a drawing. A missing text becomes empty, so that a rule can name it.
- `src/check.ts`: runs the rules, with and without the person's answers.
- `src/chat-card.ts`: the card of the chat that work began in. It is no step to count, and nobody runs it.
- `src/rules.ts`: the list of the 18 rules. `src/rules/` holds them by subject.
- `src/risky-command.ts` and `src/risky-order.ts`: what publishes, deploys or deletes, in a command and in a brief.
  `src/shell-text.ts` cuts a command into words, `src/risky-programs.ts` knows single programs such as git and curl.
- `src/fix.ts`: mends one problem. `src/mend.ts` holds the small edits.
- `src/unseen.ts`: the one list of signs that nobody can see, for commands and for ordinary writing. `replaceUnseen`
  writes them out or deletes them.
- `src/order.ts`: what comes before what. `src/rows.ts`: which steps stand side by side.
  `src/step-order.ts`: where each stands in its row, and the one order in which steps are counted.
- `src/blanks.ts`: finds and fills blanks. `src/propose-blanks.ts` finds what could become one.
- `src/change.ts`: the sentence about an edit, from `change-steps.ts`, `change-loops.ts`, `change-order.ts` and `change-texts.ts`.
- `src/carry-over.ts`: puts a change onto a drawing that has moved on since, step by step. It says which steps had to stay and why.
  `src/carry-part.ts`: what may not be in it when something else is left out, so that no check, review or question goes away alone.
- `src/author-prompt.ts`: what agents are told that draw, also to propose a change. Its rules are the sentences in `src/rules/`, so they cannot
  differ from the checker's. The example in it is checked by a test.
- `src/read-text.ts`: finds a drawing in a text.
- `src/receipt-text.ts`: the words of a receipt.
- `src/local-paths.ts`: takes the paths of a computer out of words that leave it, for a pull request and for Telegram.
- `src/check-line.ts`: the one line that says how a check ended, for the server and the page.
- `src/offered-answer.ts`: how an answer that an agent offers is shown, and whether it suggests it.
- `src/own-words.ts`: the one place that says which ready answer a person's words are, and what other words do.
- `src/permission-words.ts`: what the page, Telegram and the receipt say about a permission.
- `src/workflow-chat.ts`: how the server and the page know the chat about a whole workflow, and which words in its first
  message are the person's. It imports nothing and has an entry of its own, `@combraton/drawing/workflow-chat`.
- `src/words.ts`: how a sentence names a step or an agent.
- `src/templates.ts`: the templates that come with the app, one file each in `src/templates/`.
- `src/views/`: what page and server say to each other, one file per subject. `calls.ts` is the list of calls.
- `test/examples.ts`: one full example of everything on the wire.
- `test/damages.ts` and `test/more-damages.ts`: every kind of broken drawing, with the rule and step to be named.
- `fixtures/`: 18 drawings that three real models made on their first try. All of them can run.

## How to test it

```sh
pnpm exec vp test run combraton/drawing
```
