# Changelog

What changed for people who use Combraton, the newest on top. Versions follow
[semantic versioning](https://semver.org). Before 1.0, anything can still change between versions.

## 0.1.0, 2 January 2027

The first release, and still a beta. There is a Mac app to download, for Macs with an Apple chip. On Linux, on Windows
and on such a Mac, `npx combraton` starts it too, with nothing to build. That way came a little later than the Mac app,
with the same code. The Mac app can now also set up another computer over SSH, which nobody has used by hand yet.
[How 0.1.0 compares with the beta](combraton/docs/METRICS.md) has the numbers.

### New since the beta of 28 December

**A chat for the whole workflow**

- Ask what happens, why, and what came out, before a run, during it or after it
- Ask for a change. You see what would be different, and nothing changes before you press **Apply**. **Take it back**
  undoes it
- This chat never answers a question that is meant for you, never gives a permission and never merges. Gemini cannot
  answer there yet

**Run it again, or on a schedule**

- Run a workflow again, from the start or from a step, or make a copy with a new goal. The old run stays, and all
  runs of a workflow stand in one list
- Let a workflow start by itself at set times. A run that has a question waits for you, and a second one never
  starts while the first is open. It works only while your computer is awake and Combraton is running

**The result comes first**

- When a run ends, you first read what was found or made, with its files. Files outside the folder of the run are
  named too, when the agents told of them
- What was proved, and what nobody checked, stands beside it. A review that could not look at everything no longer
  reads like a plain "Approved"

**See the files while the work goes on**

- A panel shows every changed file, line by line, in a normal chat and in a workflow. In a workflow it also says
  which step changed it. Pictures too
- Open a file at its first changed line in your own editor, or the whole folder

**Easier steps**

- Agent, model and effort stand in one row. You choose the effort of each step, and in the settings a usual model and
  effort for each agent
- **Write it for me** writes what is missing in a step and nothing else. **Fix it** stands beside what the app can mend
  by itself. For the rest, an agent proposes a mending and you apply it
- A workflow can have 20 steps. Before, it was 12
- Move the cards while a run works. **Tidy** puts them back
- Click a name in the bar below a run to open the chat of that agent, or what a command prints

**Smaller things**

- A new chat asks in which folder to work
- Clear words when a folder has no git, when a message is too long and when a step could not start
- Claude Opus 5.6 and Claude Sonnet 5.6 are in the list of models
- The settings no longer call a version of Gemini's program good that does not work with this app, and no longer
  recommend an old one

### Before you update from the beta

- Quit Combraton first. In the Mac app, choose **Combraton**, then **Quit Combraton** in the menu bar: closing the
  window is not enough
- Then make a copy of the folder `~/.combraton`, before you start the new version. A copy made while Combraton runs can
  be broken
- An older Combraton cannot run a workflow with more than 12 steps. It loses nothing of it
- An older Combraton forgets the effort of a step when it next saves that workflow, and the usual model and effort of
  each agent when it next saves a setting

### What was in the beta already

Everything that Combraton adds to T3 Code v0.1.17:

- Drawings of the work: made by an agent from your goal, from a template, or grown from a chat
- Runs with Claude Code, Codex, Gemini and MiniMax, with reviews, checks, loops and questions to you
- A second path from a finished step, a page that compares both, and a merge into your folder
- A receipt that says what was proved and what was not, a git branch or a pull request of a run
- Memory of a project that all its agents share
- Four templates, and your own
- Questions and answers through your own Telegram bot
- A page for each project and one for all projects
- A Mac app
- Our own look, name and data folder, and no reports to anybody

Gemini and Telegram were never tried with the real services, only against made up ones.
[Status](README.md#status) says how far each part is tested.
