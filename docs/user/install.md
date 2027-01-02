# Install Combraton

Combraton runs coding agents on your computer (or server) and lets you control them from a browser. Install Combraton on the machine where your agents will run first.

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread. You can launch Combraton first and set up providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Command line

For a Mac with an Apple chip there is an [app to download](../../README.md#download-the-mac-app). It brings no `combraton` command. Everywhere else you build Combraton from this repository, as [Build it from the source](../../README.md#build-it-from-the-source) says. `pnpm combraton` in the repository builds the app and starts it. In the table, `combraton` stands for `node apps/server/dist/bin.mjs`:

| Task                          | Command                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------ |
| Start server and open web app | `combraton` (or `combraton ./my-project`)                                      |
| Start server without browser  | `combraton serve`                                                              |
| Reclaim database space        | `combraton doctor` ([Details](./background-service.md#reclaim-database-space)) |

If `combraton` reports a server is already running, connect with `combraton pair` or pass a separate `--base-dir`. Run `combraton --help` for all commands.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

| Provider         | Install and authenticate                                                                                                                | Guide                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**        | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**       | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**   | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**  | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**     | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**         | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**           | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**    | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**           | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry** | Add GitHub Copilot and other agents in **Settings → Providers → Add provider → Show more**.                                             | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Updates**: Click **Update now** on outdated provider cards (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during Combraton's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
COMBRATON_CODEX_PROBE_TIMEOUT_MS=60000 COMBRATON_CLAUDE_PROBE_TIMEOUT_MS=60000 combraton serve
```

| Provider     | Environment variable                      |
| ------------ | ----------------------------------------- |
| Codex        | `COMBRATON_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `COMBRATON_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `COMBRATON_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `COMBRATON_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `COMBRATON_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `COMBRATON_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `COMBRATON_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `COMBRATON_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `COMBRATON_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `COMBRATON_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md): overview of how Combraton works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Updating Combraton](./updating.md): keep apps, servers, and providers up to date.
