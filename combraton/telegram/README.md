# @combraton/telegram

## What it is

Questions and news of a piece of work in the person's own Telegram bot, and their answers. The app
talks to Telegram itself: nothing goes through a server of ours.

## How to use it

`apps/server/src/combraton/telegram.ts` starts `layer`. It needs our database, an HTTP client, a place
for the key (`BotKeyPlace`) and six calls of our server (`TelegramCalls`), and gives the four calls
of the settings page (`Telegram`).

## Rules

- It may import only `@combraton/drawing` of our packages.
- The bot key never reaches the page, our database, a log or an error. It is a part of the address of
  every request, so problems of the HTTP client are dropped and its tracing is off.
- Only accounts that the person allowed are answered, and only in a private chat. Anybody else is told
  once that the bot is private, and the number of their account. The person knows themselves by that
  number, because anybody can choose any name.
- Before each message we look whether its account is still allowed and whether it is still true.
- An answer goes through the same calls as in the app. What is not the same as the message showed is
  not answered.
- A command is shown whole or has no buttons. Hidden characters and strange blanks are written out, and
  a command with letters from right to left has no buttons.
- A question is answered here only when all of it stands in the message: the question, each answer and what the agent says of it.
  If not, the message has no buttons, takes no words and leads to the app.
- A button holds a hash of the words above it, so a late tap cannot decide about other words.
- Ending a run asks first, in the message itself.
- What an agent said about its work goes out without the paths of this computer. A question and a permission keep theirs,
  because nobody can answer without them.
- What an agent said in full never goes out. When a loop has used its rounds, the message has the short line of both sides and
  says that the rest is in the app.
- One message for one event. When nothing waits any more, its buttons go away. A run that went on after
  its end tells its next end too.
- Without a key it asks nobody anything.

## Where things are

- `src/telegram.ts`: the four calls of the page, and starting and stopping the connection.
- `src/connection.ts`: listening, what is said about each problem, and following all work. `src/only-doing.ts`: which
  changes it leaves out, because they tell only what an agent does at this moment.
- `src/incoming.ts`: what somebody tapped or wrote. `src/outbox.ts`: sending and changing messages.
- `src/wanted.ts`: what a piece of work wants to say, with its buttons. `src/offer.ts`: the answers of a question, and what words in reply mean. `src/finished.ts`: the message at its end. `src/message.ts`: text that fits.
- `src/bot.ts`: Telegram's Bot API. `src/store.ts`: accounts, messages and what was read already.
- `src/line.ts`: what listening and sending share. `src/needs.ts`: what the app has to give.
- `src/migration.ts`: the tables: who wrote to the bot, and what each message is about.

## How to test it

The tests use a made up Telegram server whose answers are written out as in the documentation, and a
clock that stands still.

```sh
pnpm exec vp test run combraton/telegram
```
