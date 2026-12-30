# Click tests

They open the built app in a browser and walk through it like a person: twenty-seven journeys, each with its own
project, home folder and server. In place of Claude Code and Codex two small programs of ours answer, so
no account, model or money is needed.

```sh
pnpm exec vp run --filter combraton build        # first, and after every change of the app
pnpm combraton:clicks                            # all journeys, side by side
pnpm combraton:clicks -g "normal chat" --headed  # one journey, with the browser on the screen
```

A red journey leaves a folder in `results/`: a picture of the page, what the server printed, and a
record of every click (`node_modules/.bin/playwright show-trace <trace.zip>`). GitHub keeps it for 3 days.

## Rules

- Find things as a person does: by role and by the words on the screen. No test ids and no classes.
- Never sleep. Wait for what the person waits for.
- Press Run with `pressRun` or `runFirst`. A press starts nothing before each command was in sight for a second, and
  only the button knows when that is: its `data-starts` is the one thing here that a person cannot see.
- Nothing is tried again. A journey that fails now and then has found a fault.
- Every journey also fails when the page writes an error to the console or calls another host.

## Where things are

- `journeys/`: what the person does, a file for each part of the app.
- `on-screen.ts`: what they do again and again, such as drawing from a template.
- `plays.ts`: what the made up agents do, where several journeys share it.
- `journey.ts`: starts the app for a journey, opens it and looks for errors.
- `clock.ts`, `later.ts`: put the clock of a server forward, so that a schedule is due without waiting. The app has no
  setting for that: Node.js loads this file before the app.
- `project.ts`: the made up project and home folder. It stops when a real agent would be found.
  Your own git settings play no part.
- `agents/claude.ts`, `agents/codex.ts`: the two programs. They speak what the real ones speak. What they
  do comes from `play.json` in the project (`agents/play.ts`): a list of moves for each step by its name.
- `agents/chats.ts`: the chats they have saved. Like the real ones, they refuse a number they do not know.
- `agents/mcp.ts`: uses the app's own tools, as a real agent does: to hand in the end of a step, or to propose a
  change in the chat about a workflow.
