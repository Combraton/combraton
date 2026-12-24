# @combraton/telegram

## What it is

Questions and news of a piece of work in the person's own Telegram bot. So far it holds only its tables.

## How to use it

The server will start it from `apps/server/src/combraton/`.

## Rules

- It may import only `@combraton/drawing` of our packages.
- The bot key never reaches the page or a log.

## Where things are

- `src/migration.ts`: the tables: who wrote to the bot, and which request a message asks about.

## How to test it

```sh
pnpm exec vp test run combraton/telegram
```
