# Glossary

One word for one thing, on screen and in code. Where T3 Code uses another word, it is given so you can find
it. **Today** means the app has it now. **Planned** means it comes with the drawing or memory, as
[design.md](design.md) says.

| Word        | What it means                                                                             | T3 Code's word                                                             | State   |
| ----------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------- |
| chat        | One conversation with an agent                                                            | `thread`. The app still says "thread" on screen                            | Today   |
| agent       | A coding agent that does work, such as Claude Code or Codex                               | `agent`. Its program is a `provider`, one set up copy a `providerInstance` | Today   |
| saved point | The files of a project as they were at one moment                                         | `checkpoint`                                                               | Today   |
| folder      | The directory an agent works in: your own, or a separate one                              | `worktree` for a separate one, `checkout` for your own                     | Today   |
| branch      | A second way from a finished step, in its own folder. A git branch is called "git branch" | `fork` copies a chat. `branch` is the git branch                           | Planned |
| drawing     | The picture of a piece of work: its steps and the arrows between them                     | `workflow` is T3's script that runs steps                                  | Planned |
| step        | One card in a drawing: an agent, a check, a question or a review                          | `step`, in T3's workflows                                                  | Planned |
| check       | A step that runs a command. It passes or fails                                            |                                                                            | Planned |
| question    | A step that stops and asks you                                                            | `ask`, in T3's workflows                                                   | Planned |
| review      | A step in which a second agent reads the work. It is not proof                            |                                                                            | Planned |
| loop        | An arrow back to an earlier step, with a limit                                            |                                                                            | Planned |
| run         | One time a drawing is carried out. In T3's chats, a run is one turn of the agent          | `run`, also called a `turn`                                                | Planned |
| receipt     | The short account at the end: asked, done, proved, not proved, decisions                  |                                                                            | Planned |
| memory      | What agents and you keep between steps and runs, with its source                          |                                                                            | Today   |
| template    | A drawing saved for reuse, with a name, "use it when" and blanks                          |                                                                            | Planned |
| blank       | A part of a template that you fill in before a run                                        |                                                                            | Planned |

The person using the app is "you" on screen and "the person" in documents.
