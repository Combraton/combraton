# Brand

## What it is

Our name, our version, our mark and the credit to T3 Code. T3 Code's trademark rules ask a fork
to use its own name and logo. This folder does that without editing the many T3 files that say
"T3 Code": a small build plugin renames the text while the web app and the server are bundled.

## How to use it

- `pnpm exec vp run --filter combraton build` puts the name on. There is nothing else to run.
- After changing `mark.svg` or the icon colours, run `node combraton/brand/make-icons.ts` and
  commit the files it writes: in `icons/` for the desktop app, and in `apps/web/public/` and `apps/docs/public/`.
  The pictures `apps/desktop/resources/dmg/*.svg` hold a copy of the mark; change that by hand.

## Rules

- No picture of T3's mark stays here. A search for the name does not find a drawing, so look at new pictures of a T3 release.
- The plugin changes visible words only: "T3 Code", phrases such as "T3 server", and the command
  hints people copy (`t3 pair` becomes `combraton pair`), and the command's own name in the
  command tree. Identifiers, addresses, package names,
  the MCP server `t3-code` and the file `t3.json` stay. So do "T3 Connect", "T3 Chat" and
  "T3 Tools", which are other products.
- A translation file puts "T3" where its language wants it, so there every "T3" is our name,
  except before "Code", "Connect" and "Chat", and in texts whose English says "T3 team" or
  "T3 Tools". T3's translation files stay as they are.
- The credit line lives in `credit.ts`, the one file the plugin leaves alone. When we move to a
  newer T3 Code, change the version number there.
- A dev server (`vp run dev`) still shows T3's name. Translations are found by the English text
  as it runs there, so renaming would lose them.
- Do not edit T3's text to rename it. Add a rule to `name.ts` and a test instead.

## Where things are

| File            | What it holds                                   |
| --------------- | ----------------------------------------------- |
| `product.ts`    | The name and our version number                 |
| `name.ts`       | The build plugin that renames                   |
| `credit.ts`     | The credit line                                 |
| `mark.svg`      | The logo                                        |
| `make-icons.ts` | Makes every icon from the mark                  |
| `icons/`        | The icons of the desktop app, for every channel |

The plugin is added in `apps/web/vite.config.ts` and `apps/server/vite.config.ts`.

## How to test it

```sh
pnpm exec vp test run combraton/brand combraton/scripts/check-name.test.ts
pnpm exec vp run --filter combraton build
node combraton/scripts/check-name.ts
```

The last command reads the built files and fails where "T3 Code" shows outside the credit line,
where `~/.t3` shows, or where the rename would still change something.
Then switch the built app to German and look: a translated sentence should say Combraton.
