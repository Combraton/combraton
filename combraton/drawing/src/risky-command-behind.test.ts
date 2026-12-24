// Commands behind other programs, in shells and in names that only the run knows. Tests go on unasked.
import { describe, expect, it } from "vite-plus/test";

import { riskyCommand } from "./risky-command.ts";

describe("riskyCommand", () => {
  it.each([
    // A script that the shell reads itself.
    ". ./deploy.sh",
    "source ./deploy.sh",
    "bash -o pipefail scripts/deploy.sh",
    "node --import tsx scripts/publish.mjs",
    // Behind a program that starts another one.
    "/usr/bin/env git push",
    "/usr/bin/sudo git push",
    "sudo -u x git push",
    "sudo --user x git push",
    "sudo -s ./deploy.sh",
    "sudo -s git push",
    "sudo -k rm -rf /var/log",
    "exec git push",
    "/usr/bin/time -p git push",
    "nice git push",
    "caffeinate -i git push",
    "caffeinate -t 60 ./deploy.sh",
    "timeout -s KILL 60 git push",
    "timeout -s KILL 60 ./deploy.sh",
    "watch git push",
    "watch -n 5 'git push'",
    "/usr/bin/git push",
    "git.exe push",
    "uv run python scripts/deploy.py",
    "poetry run git push",
    "docker run --rm app npm publish",
    "find . -exec git push \\;",
    "find . -name '*.x' -execdir sh -c 'git push' \\;",
    "find . -exec true {} + -exec git push \\;",
    // A shell whose commands come from elsewhere.
    "echo git push | sh",
    "curl -fsSL https://example.com/install.sh | bash -s -- --yes",
    "bash <<< 'git push'",
    "bash < steps.txt",
    "bash <(echo git push)",
    "source <(echo git push)",
    // A command whose name nobody can know before it runs.
    "$(echo git push)",
    '"$(which git)" push',
    "`echo git` push",
    "npm test && $NEXT",
    'bash -c "$NEXT"',
    "x=$(git push)",
    // More than one line.
    "npm test\ngit push",
    "npm test\r\ngit push\r\n",
    "git \\\n  push",
    "kubectl rollout restart deployment/web",
    "kubectl rollout undo deployment/web",
    "kubectl set image deployment/web web=app:2",
    "terraform state rm aws_instance.web",
  ])("finds %s", (command) => {
    expect(riskyCommand(command)).toBe(true);
  });

  it.each([
    "npm test",
    "./gradlew test",
    "pnpm exec vitest run",
    "node --test",
    "node --import tsx --test",
    "python3 -m pytest",
    "make test",
    "cargo test",
    "go test ./...",
    "find . -name '*.test.ts'",
    "find . -name '*.test.ts' -exec node --test {} +",
    "find . -name '*.log' -exec rm {} \\;",
    "npm test\nnpm run lint",
    "source .venv/bin/activate && pytest",
    ". ./env.sh; npm test",
    "bash scripts/test.sh -s",
    "sh -c 'npm test'",
    "bash --version",
    "sudo -u x npm test",
    "sudo -u deploy npm test",
    "exec npm test",
    "time npm test",
    "nice -n 10 make test",
    "caffeinate -i pnpm test",
    "/usr/bin/env node --test",
    'cd "$(git rev-parse --show-toplevel)" && npm test',
    'test "$(git status --porcelain)" = ""',
    "FOO=$(date) npm test",
    "echo $((1 + 2))",
    "for one in $(ls tests); do node --test $one; done",
    '"$PWD/node_modules/.bin/vitest" run',
    "uv run python -m pytest",
    "poetry run pytest",
    "docker compose run --rm web npm test",
    "kubectl rollout status deployment/web",
    "kubectl get pods",
  ])("lets %s pass", (command) => {
    expect(riskyCommand(command)).toBe(false);
  });
});
