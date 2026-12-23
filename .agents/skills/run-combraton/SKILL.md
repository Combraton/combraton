---
name: run-combraton
description: Build Combraton, start it with its own data folder and a made up home, sign in, click through it and stop it. Use to check a change in the real app, to take a picture of a screen, or to try the development server.
---

# Run Combraton

Every test server gets a new data folder and a made up home folder. Never use `~/.combraton` or `~/.t3`.
Stop only a process whose number you saved. Run these from the repository root.

## Make a place for this run

```sh
run="$(mktemp -d "${TMPDIR:-/tmp}/combraton.XXXXXX")"
mkdir -p "$run/home" "$run/data/userdata" "$run/project"
git -C "$run/project" init -q
git -C "$run/project" -c user.name=test -c user.email=test@example.invalid commit -q --allow-empty -m start
echo "$run"
```

If your tool starts a new shell for each command, note the folder. A new shell does not remember `$run`.

## Add the free test agent

It plays recorded answers, so no paid model is used. A built app needs it written into its settings:

```sh
cat > "$run/data/userdata/settings.json" <<EOF
{
  "providerInstances": {
    "devReplay": {
      "driver": "acpRegistry",
      "displayName": "Replay (dev)",
      "enabled": true,
      "config": {
        "source": "local",
        "commandPath": "$(command -v node)",
        "commandArgs": ["$PWD/apps/server/scripts/dev-replay-agent.ts"]
      }
    }
  }
}
EOF
```

Its models are recordings: `showcase`, `todo-list` and `approval`.

## Build and start

```sh
pnpm install
pnpm exec vp run --filter t3 build
env -i HOME="$run/home" PATH="$PATH" node apps/server/dist/bin.mjs serve \
  --base-dir "$run/data" --port 4791 > "$run/server.log" 2>&1 &
echo $! > "$run/server.pid"
```

Use another port if 4791 is taken. `lsof -nP -iTCP:4791 -sTCP:LISTEN` prints nothing when it is free.

## Sign in and click through

Open the `Pairing URL` from `$run/server.log` in a browser or your browser tool. A link works once. For
another one:

```sh
env -i HOME="$run/home" PATH="$PATH" node apps/server/dist/bin.mjs pair --base-dir "$run/data"
```

Add the test project and run one turn, then look at it in the browser:

```sh
env -i HOME="$run/home" PATH="$PATH" node apps/server/dist/bin.mjs \
  project add "$run/project" --base-dir "$run/data"
env -i HOME="$run/home" PATH="$PATH" node apps/server/dist/bin.mjs \
  thread start "$run/project" "Show me a short tour" --provider devReplay --model showcase \
  --base-dir "$run/data" --wait
```

Walk through what you changed as a person would. Look at the chat, the sidebar, Settings and the command
palette when your change can reach them.

Before you take a picture for a pull request, hide the computer's name, which the chat list shows:

```sh
env -i HOME="$run/home" PATH="$PATH" node apps/server/dist/bin.mjs \
  environment name "Demo computer" --base-dir "$run/data"
```

## Stop

```sh
kill "$(cat "$run/server.pid")"
```

## The development server, for work on the web app

```sh
env -i HOME="$run/home" PATH="$PATH" pnpm dev --home-dir "$run/dev" > "$run/dev.log" 2>&1 &
echo $! > "$run/dev.pid"
```

Open the `pairingUrl` from `$run/dev.log`. It already has the test agent, and it shows T3's name instead of
ours. Always give `--home-dir`: without it, a git worktree copies the chats of `~/.combraton` into its own
folder on the first start. Never set `VITE_HTTP_URL` or `VITE_WS_URL`. Stop it with
`kill "$(cat "$run/dev.pid")"`.

To put unusual data on screen, read [the database notes](references/sqlite-fixtures.md).
