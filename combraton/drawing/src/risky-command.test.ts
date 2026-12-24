import { describe, expect, it } from "vite-plus/test";

import { riskyCommand } from "./risky-command.ts";
import { splitCommands } from "./shell-text.ts";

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
    "sudo -u root rm -rf /x",
    "gh -R o/r release create v1",
    "gh --repo o/r pr merge 1",
    "gh api -X DELETE repos/o/r",
    "git --git-dir x push",
    "timeout 60 git push",
    "nice -n 10 git push",
    'eval "git push"',
    'sudo eval "git push"',
    "echo x | xargs git push",
    "xargs -I{} npm publish {}",
    "ls | xargs -n 1 rm",
    "git push # --dry-run",
    "curl -X POST https://api.example.com/pay",
    "curl -sXPUT https://api.example.com/users/1",
    "curl -d a=1 https://api.example.com/pay",
    "curl --data-raw '{}' https://api.example.com/pay",
    "curl -F file=@a.zip https://api.example.com/files",
    "curl --upload-file a.zip https://api.example.com/files",
    'curl --request PATCH "$API/users/1"',
    "curl -d a=1 http://localhost.example.com/",
    "curl -d a=1 http://localhost:1@example.com/",
    "wget --method=DELETE https://api.example.com/users/1",
    "wget --post-data a=1 https://api.example.com/pay",
    "aws cloudformation deploy --stack-name x",
    "supabase db push",
    "find -L ~ -delete",
    "mysql -e 'TRUNCATE users'",
    'echo "DROP TABLE users" | psql',
    "psql <<SQL\nDROP TABLE users;\nSQL",
    "wrangler --env test deploy",
    "make test deploy",
    "python -m twine upload dist/*",
    "npx prisma migrate reset --force",
    "heroku container:release web",
    "docker compose push",
    "(cd dist && npm publish)",
    "npm publish # now",
    "find / -name x -exec rm {} \\;",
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
    "npm run build:release",
    "cargo test publish",
    "python manage.py test publish",
    "uv run pytest -k deploy",
    "curl -f https://example.com/health",
    "curl -fsSL https://example.com/a.tar.gz -o a.tar.gz",
    "curl -X POST http://localhost:3000/pay -d a=1",
    "curl -d a=1 127.0.0.1:3000/pay",
    "curl -X GET -d '{}' https://example.com/search",
    "curl -G -d q=1 https://example.com/search",
    "wget https://example.com/a.tar.gz",
    "wget --post-data a=1 http://localhost:3000/pay",
    "gh -R o/r release view v1",
    "gh api repos/o/r",
    "timeout 60 npm test",
    "ls | xargs -n 1 wc -l",
    "find . -name '*.ts' | xargs eslint",
    "npm test # then git push",
    "supabase start",
    "python -m pytest tests/test_publish.py",
    "docker compose up -d && npm test",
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

  it("survives a command of any length and depth", () => {
    const parts = ["rm -rf dist && ", `'"\\`, "$(", "bash -c ", "../", "npm exec ", '"$(', "A= "];
    for (const part of parts) {
      expect(typeof riskyCommand(part.repeat(10_000 / part.length))).toBe("boolean");
      expect(riskyCommand(part.repeat(100_000))).toBe(true);
    }
  });
});

it("does not follow commands inside of commands without end", () => {
  for (const part of ["xargs ", "npm exec ", "python -m ", "ssh a ", "sh -c ", "eval "]) {
    expect(riskyCommand(part.repeat(1_000)), part).toBe(part !== "sh -c " && part !== "eval ");
  }
  expect(riskyCommand(`echo "${"$(".repeat(4_000)}"`)).toBe(false);
});

describe("splitCommands", () => {
  it("leaves out comments, but not a # inside of a word", () => {
    expect(splitCommands("a # b; c\nd#e # f")).toEqual([["a"], ["d#e"]]);
  });

  it("follows quotes, and keeps a redirect in one command", () => {
    expect(splitCommands(`FOO=1 a "b c" 'd;e' f\\ g 2>&1 | h; i`)).toEqual([
      ["FOO=1", "a", "b c", "d;e", "f g", "2>&1"],
      ["h"],
      ["i"],
    ]);
  });
});
