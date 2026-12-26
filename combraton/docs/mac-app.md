# Combraton as an app on your Mac

On a Mac with an Apple chip you can build Combraton as an app. You also need [Rust](https://rustup.rs) and
Apple's command line tools (`xcode-select --install`).

Stop Combraton before you build.

```sh
pnpm install
pnpm combraton:desktop
```

The command ends by saying where `Combraton.app` is. The app has the same chats and drawings as
`pnpm combraton` and keeps them in the same place, so use one of the two at a time.

- **Closing the window stops nothing.** Click Combraton in the Dock to come back.
- **Quitting stops the runs.** When runs are at work, the app asks once: "1 run is at work. Quitting stops
  it. When you open Combraton again, it goes on or asks you to continue." For more runs: "2 runs are at work.
  Quitting stops them. When you open Combraton again, they go on or ask you to continue."
- **It can tell you when a run needs you.** Choose **Tell me when it needs me** at a run, or set it in
  **Settings**, **General**. A message names the project, not the work or what an agent wrote. The number on
  the Dock icon shows what waits, with or without messages. We have not seen whether macOS shows the messages
  of an app that Apple has not signed. With a browser window and the app open at the same time, one question
  gives two messages: that stays, because macOS may not show the app's message at all, and two messages are
  better than none.
- **A `combraton://work/…` link opens that run.** A link starts, answers and allows nothing.

Apple has not signed the app, so if macOS refuses to open it, open **System Settings**, then **Privacy &
Security**, and click **Open Anyway**. You need to do this only once.
