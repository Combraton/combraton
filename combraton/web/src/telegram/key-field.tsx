import { useId, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { useDoing } from "./use-doing.ts";

/** Takes the key of the bot. The page forgets it as soon as the server has it. */
export function KeyField() {
  const { connectTelegram } = useCalls();
  const { doing, problem, run } = useDoing();
  const [botKey, setBotKey] = useState("");
  const id = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => connectTelegram({ botKey }),
          () => setBotKey(""),
        );
      }}
    >
      <label htmlFor={id} className="block font-medium">
        Key of your bot
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={botKey}
          onChange={(event) => setBotKey(event.target.value)}
          className="h-8 min-w-0 flex-1 rounded-(--control-radius) border border-input bg-background px-3 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-input/32"
        />
        <Button type="submit" look="main" disabled={doing || botKey.trim() === ""}>
          {doing ? "Connecting" : "Connect"}
        </Button>
      </div>
      <p className="text-muted-foreground">
        Whoever has this key controls the bot. Combraton keeps it with your other secrets on this
        computer and never shows it again.
      </p>
      {problem === null ? null : <ProblemNote problem={problem} />}
    </form>
  );
}
