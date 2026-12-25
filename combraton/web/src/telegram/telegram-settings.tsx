import type { TelegramView } from "@combraton/drawing/views";
import { useMemo, useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { type Watched, watchedStore } from "../watched.ts";
import { Accounts } from "./accounts.tsx";
import { KeyField } from "./key-field.tsx";
import { useDoing } from "./use-doing.ts";

const telegramStore = ({ watchTelegram }: Calls) =>
  watchedStore<TelegramView | null, TelegramView>(
    null,
    (_before, view) => view,
    (onUpdate, onProblem) => watchTelegram({}, onUpdate, onProblem),
  );

function useTelegram(): Watched<TelegramView | null> {
  const calls = useCalls();
  const store = useMemo(() => telegramStore(calls), [calls]);
  return useSyncExternalStore(store.subscribe, store.read);
}

const steps = [
  'In Telegram, write /newbot to @BotFather. It asks for a name and a username that ends in "bot".',
  "BotFather answers with the key of the bot. Copy the whole key.",
  "Enter the key here. Then write any message to your bot, and allow the number that it tells you.",
];

function HowTo() {
  return (
    <ol className="space-y-2">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-3">
          <span className="w-4 shrink-0 text-right text-muted-foreground tabular-nums">
            {index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

function Connection({ view }: { readonly view: TelegramView }) {
  const { disconnectTelegram } = useCalls();
  const { doing, problem, run } = useDoing();
  const { state, botName } = view;
  const name = botName === null ? "your bot" : `@${botName}`;
  return (
    <>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 truncate font-medium">
          {state === "on"
            ? `Connected to ${name}`
            : state === "connecting"
              ? "Connecting to Telegram"
              : `Not connected to ${name}`}
        </p>
        <Button size="small" disabled={doing} onClick={() => run(() => disconnectTelegram({}))}>
          Disconnect
        </Button>
      </div>
      {view.problem === null ? null : (
        <ProblemNote problem={{ message: view.problem, nextAction: "" }} />
      )}
      {problem === null ? null : <ProblemNote problem={problem} />}
      {state === "refused" ? <KeyField /> : null}
      <Accounts accounts={view.accounts} botName={name} isOn={state === "on"} />
    </>
  );
}

/** What the Telegram page shows for one state of the connection. */
export function TelegramScreen({
  state: view,
  problem,
}: Pick<Watched<TelegramView | null>, "state" | "problem">) {
  return (
    <section className="space-y-5 text-sm text-foreground">
      <header className="space-y-1">
        <h2 className="text-base font-semibold">Telegram</h2>
        <p className="text-muted-foreground">
          Your own bot writes to you when a workflow needs you, failed or is done. You answer with a
          button. All messages go through Telegram's servers: questions, commands, results and a
          short receipt. Nothing goes through a server of ours.
        </p>
      </header>
      {problem === null ? null : <ProblemNote problem={problem} />}
      {view === null ? null : view.state === "off" ? (
        <>
          <HowTo />
          <KeyField />
        </>
      ) : (
        <Connection view={view} />
      )}
    </section>
  );
}

/** The Telegram page of the settings: making a bot, entering its key, and who may answer. */
export const TelegramSettings = () => <TelegramScreen {...useTelegram()} />;
