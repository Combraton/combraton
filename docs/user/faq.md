# FAQ

## Is Combraton a harness?

No. A harness turns an LLM into an agent (tools, execution loop, and results)—like Claude Code's Agent SDK or Codex App Server. Combraton drives those harnesses through one fast interface; it does not work without at least one installed agent.

Bring your own: Claude Code, Codex, Grok Build, OpenCode, Google Antigravity, Kiro, Pi, Muse Code, fx, or any [ACP agent](./providers-acp.md). See [Provider setup](./install.md#providers).

## Why use Combraton instead of Claude Code or the Codex app?

- **Bring your own subscription**: Use Claude, Codex, and every other agent you already have installed in one place.
- **Remote**: Run `combraton serve` on another computer and use it from your browser.
- **Open source (MIT)**: Fork the source code under your own branding if you ever want something different.

## Can I use Combraton with my Claude Code subscription?

Yes.

## How much does Combraton cost?

Nothing. You pay your own model/agent providers. Combraton has no accounts and no paid service.

## Can I fork or redistribute Combraton?

Yes, under the [MIT License](../../LICENSE). It covers the source code, not names or logos. See [TRADEMARK.md](../../TRADEMARK.md).

## Why is my Claude 5-hour limit draining so fast?

Since v0.1.7, Claude in Combraton drains your 5-hour limit at the same rate as Claude Code directly (an earlier Anthropic Agent SDK discrepancy has been resolved). If you still see it, [update Combraton](./updating.md) on the machine running your agents.

## How do I use Combraton remotely?

Your agents run wherever the Combraton server runs (desktop, server, or VPS). Run `combraton serve` on that machine and connect over your LAN or Tailscale. See [Remote access](./remote-access.md).

## How do I use Combraton on my phone?

There is no phone app. Open Combraton in the browser of the phone, with a pairing link. Your computer runs the agents and must stay on. See [Remote access](./remote-access.md).

## Will I get banned for using my subscription?

No. Combraton stays within the TOS of Claude Code, Codex, Google Antigravity, Grok Build, and official ACP bindings.

## Can I add a bunch of accounts for one provider?

Combraton intentionally does not include an automatic multi-account switcher to avoid risking provider TOS bans. Adding a separate work/personal account is supported ([Codex](./providers-codex.md#use-multiple-accounts), [Claude](./providers-claude.md#multiple-accounts-and-presets)). For larger pools managed externally (e.g. via [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)), Combraton can display pooled limits under Usage ([Connect a hub](./usage.md#connect-a-cliproxyapi-hub)).

## Can I use an API key or OpenRouter instead of a subscription?

Yes. Add another provider instance in **Settings → Providers** with its own environment variables and endpoint (your subscription setup stays untouched). See [OpenRouter for Claude](./providers-claude.md#openrouter-and-local-routers) and [Providers](./install.md#providers).

## Does Combraton support local models?

No. Combraton focuses on frontier coding agents.

## Does my code go to Combraton servers?

No. There are none. Code and prompts go directly from your machine to your chosen provider, and Combraton sends no usage reports.

## Worktrees are eating my disk. How do I clean them up?

Enable automatic cleanup or run **Delete now** in **Settings → Worktrees → Cleanup**. See [Storage cleanup](./project-settings.md#storage-cleanup).

## Is there voice input?

Yes—through the computer that runs the server. See [Voice input](./voice-input.md).

## Does it work on Windows, Mac, and Linux?

We try it on macOS, and our automatic checks build it on Linux. We have not tried Windows. See [Install](./install.md).

## Why is my provider not showing up?

Usually the provider CLI is not installed, not signed in, or not on the `PATH` of the **server machine** (especially with version managers). Authenticate on the server machine first (e.g. `codex login` or `claude auth login`) and set **Binary path** in **Settings → Providers** if needed.
