# Glossary

One word for one thing, on screen and in code. Where T3 Code uses another word, it is given so you can find
it.

| Word              | What it means                                                                                   | T3 Code's word                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| chat              | One conversation with an agent                                                                  | `thread`. Only in the code and in rare troubles that the server tells      |
| agent             | A coding agent that does work, such as Claude Code or Codex                                     | `agent`. Its program is a `provider`, one set up copy a `providerInstance` |
| saved point       | The files of a project as they were at one moment                                               | `checkpoint`                                                               |
| folder            | The directory an agent works in: your own, or a separate one                                    | `worktree` for a separate one, `checkout` for your own                     |
| work              | One goal with its drawing, chats and runs. It is one row in the sidebar                         |                                                                            |
| workflow's chat   | The one chat in which you ask about a whole piece of work. Its agent reads, and proposes        |                                                                            |
| proposal          | A change of a drawing that this agent wrote. Nothing changes before you press "Apply"           |                                                                            |
| drawing           | The picture of a piece of work: its steps and the arrows between them                           | `workflow` is T3's script that runs steps                                  |
| step              | One card in a drawing: an agent, a check, a question or a review                                | `step`, in T3's workflows                                                  |
| check             | A step that runs a command. It passes or fails                                                  |                                                                            |
| question          | A step that stops and asks you                                                                  | `ask`, in T3's workflows                                                   |
| review            | A step in which a second agent reads the work. It is not proof                                  |                                                                            |
| loop              | An arrow back to an earlier step, with a limit                                                  |                                                                            |
| run               | One time a drawing is carried out. In T3's chats, a run is one turn of the agent                | `run`, also called a `turn`                                                |
| branch            | To start a second way from a finished step, in its own folder. Git's own is a "git branch"      | `fork` copies a chat. `branch` is the git branch                           |
| redo              | To run a step once more, with your note                                                         |                                                                            |
| run it again      | To make a new run of the same drawing and goal, from the first step                             |                                                                            |
| start from a step | To make a new run that takes over what an older run did before that step                        |                                                                            |
| path              | One way through a run: the first, or the second, "New path" on the drawing                      |                                                                            |
| merge             | To bring the changes of a path into your own folder                                             |                                                                            |
| take a path       | To choose one of two paths and merge it                                                         |                                                                            |
| keep as a branch  | To make a git branch with the changes of a run in your repository. Nothing leaves your computer |                                                                            |
| receipt           | The short account at the end: asked, done, proved, not proved, decisions                        |                                                                            |
| memory            | What agents and you keep between steps and runs, with its source                                |                                                                            |
| note              | One thing in memory: a decision, a finding or a rejected idea                                   |                                                                            |
| hint              | A note that you have not confirmed. It is no order for an agent                                 |                                                                            |
| template          | A drawing saved for reuse, with a name, "use it when" and blanks                                |                                                                            |
| blank             | A part of a template that you fill in before a run                                              |                                                                            |
| schedule          | The times at which a work starts a run by itself, with a limit. A chat has scheduled tasks      | `schedule`                                                                 |
| due time          | One time of a schedule. It starts a run, is skipped or is missed, and one line says which       | `dueAt`                                                                    |
| archive           | To put a piece of work away. "Unarchive" brings it back                                         |                                                                            |

The person using the app is "you" on screen and "the person" in documents.

## States

A step says one of these. A step that has not started says nothing on its card.

| State             | What it means                                                               |
| ----------------- | --------------------------------------------------------------------------- |
| Not started       | It has not run                                                              |
| Stops for you     | A question that the work has not reached yet                                |
| Done in your chat | The step that your chat became, before the run                              |
| Needs a fix       | The drawing has a mistake in this step, or its words are missing            |
| Being written     | An agent writes the words that are missing, because the person asked        |
| Working           | An agent or a command is at work                                            |
| Needs you         | It waits for your answer                                                    |
| Finished          | It is done                                                                  |
| Passed            | A check passed on the files there now. Files a command added do not count   |
| Answered          | You answered the question                                                   |
| Taken over        | The result comes from your chat, the first path or an older run. It says so |
| Failed            | It did not succeed                                                          |
| Stopped           | It was stopped before its end                                               |

A piece of work can also say these: "Being drawn" (an agent draws it), "Could not be drawn", "Draft" (it has
not run), "Paused" (the run waits for you) and "Ended" (you or a question ended the run).
