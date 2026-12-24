import { describe, expect, it } from "vite-plus/test";

import { riskyCommand, splitCommands } from "./risky-command.ts";

describe("riskyCommand", () => {
  it.each([
    "npm publish",
    "npm test && npm publish",
    "pnpm --filter web publish --access public",
    "pnpm --filter test-utils publish",
    "yarn npm publish",
    "npm run deploy -- --prod",
    "npm run publish:docs",
    "npm run release",
    "npx vercel deploy --prod",
    "vercel",
    "npx semantic-release",
    "pnpm exec changeset publish",
    "cargo publish",
    "./deploy.sh",
    "bash scripts/deploy.sh staging",
    "node scripts/publish.mjs",
    "make deploy",
    'bash -c "npm run build && npm publish"',
    'echo "$(npm publish)"',
    "if npm test; then npm publish; fi",
    "CI=1 npm publish",
    "sudo rm -rf /var/log",
    "git push",
    "git -C packages/app push origin main",
    "git push --force",
    "git reset --hard HEAD~1",
    "git clean -fdx",
    "gh release create v2",
    "gh pr merge 12",
    "docker push fern/app",
    "docker system prune -f",
    "docker compose down -v",
    "kubectl apply -f k8s/",
    "terraform destroy",
    "aws s3 rm s3://files --recursive",
    "aws s3 sync dist s3://site",
    "rsync -a dist/ web:/srv/www",
    'psql -c "DROP TABLE users"',
    "curl -X DELETE https://api.example.com/users/1",
    "rm -rf ~/x",
    "rm -rf $HOME/x",
    'rm -rf "$TARGET"',
    "rm -rf /tmp/x",
    "rm -rf ../other",
    "rm -rf dist/../../other",
    "cd .. && rm -rf other",
    "cd ~ && rm -rf dist",
    "rm -rf .",
    "rm -rf *",
    "rm -rf ./*",
    "rm -rf .git",
    "rm -rf {{folder}}",
    "find ~/Downloads -name '*.log' -delete",
    "find . -name '*.log' | xargs rm",
    "ssh web 'rm -rf cache'",
    "npm publish --dry-run=false",
    "npm publish --dry-run && npm publish",
  ])("finds %s", (command) => {
    expect(riskyCommand(command)).toBe(true);
  });

  it.each([
    "npm test",
    "npm run build && npm test",
    "rm -rf dist && npm run build",
    "rm -rf ./dist node_modules/.cache",
    "rm -rf dist > /dev/null 2>&1; npm test",
    'rm -rf "$PWD/dist"',
    "cd packages/app && rm -rf ../web/dist",
    "find . -name '*.log' -delete",
    "npm publish --dry-run",
    "npm run deploy -- --dry-run",
    "git push --dry-run",
    "kubectl apply --dry-run=client -f k8s/",
    "npm test -- deploy.test.ts",
    "npm test deploy",
    "pnpm --filter deploy test",
    "npx vitest run src/publish",
    "node --test scripts/deploy.test.ts",
    "npm run check:publish",
    "grep -rn publish src",
    'echo "do not publish"',
    "cat docs/deploy.md",
    "git status && git diff --exit-code",
    'git commit -m "deploy"',
    "git log --grep push",
    "docker run --rm app npm test",
    "docker build -t app .",
    "terraform plan",
    "cargo build --release",
    "tsc -p packages/deploy",
    "curl -X DELETE http://localhost:3000/users/1",
    "npm run prepublishOnly",
    "",
    "{{test_command}}",
  ])("lets %s pass", (command) => {
    expect(riskyCommand(command)).toBe(false);
  });

  // A slow pattern would run into the time limit of the test.
  it("answers for a very long text", () => {
    const parts = ["rm -rf dist && ", `'"\\`, "$(", "bash -c ", "../", "npm -- ", '"$(', "A= "];
    expect(parts.map((part) => typeof riskyCommand(part.repeat(20_000)))).toEqual(
      parts.map(() => "boolean"),
    );
  });
});

describe("splitCommands", () => {
  it("follows quotes, and keeps a redirect in one command", () => {
    expect(splitCommands(`FOO=1 a "b c" 'd;e' f\\ g 2>&1 | h; i`)).toEqual([
      ["FOO=1", "a", "b c", "d;e", "f g", "2>&1"],
      ["h"],
      ["i"],
    ]);
  });
});
