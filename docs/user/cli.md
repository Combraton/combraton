# CLI reference (`combraton`)

The `combraton` command runs and manages Combraton servers, background services, remote access, threads, workflows, and diagnostics. Run `combraton --help` or `combraton <command> --help` for full flags.

See [Install Combraton](./install.md#command-line) for installation (`curl -fsSL https://combraton.invalid/install.sh | sh`, `irm https://combraton.invalid/install.ps1 | iex`, or `npx combraton@latest`).

## Running and connecting

| Command                                | Description                                                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `combraton [path]` / `combraton start` | Start a foreground server and open the web app (optionally in a project directory).                                           |
| `combraton serve`                      | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                  |
| `combraton app [path]`                 | Open a directory as a project/thread in the running desktop app.                                                              |
| `combraton up`                         | Interactive setup for remote access (Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `combraton connect`                    | Manage Connect (`combraton connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).              |
| `combraton status`                     | Show how other devices can reach this host (`--json`).                                                                        |
| `combraton pair`                       | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                 |

## Background service and updates

| Command                      | Description                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `combraton service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `combraton update [version]` | Update `combraton` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                             |
| `combraton install`          | Install this version as the `combraton` command. To install the background service, run `combraton service install`.                                |
| `combraton uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.combraton/userdata` and `service.env`).                                 |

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
| `combraton auth`        | Manage pairing codes, sessions, and Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                          |
| `combraton theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                          |
| `combraton policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                                                    |

## Diagnostics and maintenance

| Command                   | Description                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `combraton doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `combraton browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `combraton browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `combraton trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `combraton triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the Combraton triage playbook.             |
| `combraton feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
