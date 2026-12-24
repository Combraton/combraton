# CLI reference (`combraton`)

The `combraton` command runs and manages Combraton servers, threads, workflows, and diagnostics. Run `combraton --help` or `combraton <command> --help` for full flags.

See [Install Combraton](./install.md#command-line) for how to build and start Combraton.

## Running and connecting

| Command                                | Description                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `combraton [path]` / `combraton start` | Start a foreground server and open the web app (optionally in a project directory).                          |
| `combraton serve`                      | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`). |
| `combraton pair`                       | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                |

## Threads, projects, and workflows

| Command              | Description                                                                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `combraton thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-combraton-thread). |
| `combraton project`  | Manage projects on the host (e.g. `combraton project add <path> --track <folder>`).                                                                                                                                               |
| `combraton workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                            |

## Environments, auth, themes, and policy

| Command                 | Description                                                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `combraton environment` | Name this environment on every device (`combraton environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `combraton auth`        | Manage pairing codes and sessions (`pairing create`, `session list/revoke/issue`).                                                                                                           |
| `combraton theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                          |
| `combraton policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                                                    |

## Diagnostics and maintenance

| Command                   | Description                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `combraton doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `combraton browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `combraton browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `combraton trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
