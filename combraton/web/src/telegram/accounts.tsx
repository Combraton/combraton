import type { TelegramView } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { Badge, Button, ProblemNote } from "../parts/index.ts";
import { useDoing } from "./use-doing.ts";

type Account = TelegramView["accounts"][number];

function AccountRow({ accountId, name, allowed }: Account) {
  const { allowTelegramAccount } = useCalls();
  const { doing, problem, run } = useDoing();
  return (
    <li className="space-y-2 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-medium">
            <span className="tabular-nums">Number {accountId}</span>
            {allowed ? null : <Badge look="needsYou">Asks</Badge>}
          </p>
          <p className="truncate text-muted-foreground">{name}</p>
        </div>
        <Button
          size="small"
          look={allowed ? "normal" : "main"}
          aria-label={`${allowed ? "Stop allowing" : "Allow"} number ${accountId}`}
          disabled={doing}
          onClick={() => run(() => allowTelegramAccount({ accountId, allowed: !allowed }))}
        >
          {allowed ? "Stop allowing" : "Allow"}
        </Button>
      </div>
      {problem === null ? null : <ProblemNote problem={problem} />}
    </li>
  );
}

/** Everyone who wrote to the bot, and whether they may answer. */
export function Accounts({
  accounts,
  botName,
  isOn,
}: {
  readonly accounts: readonly Account[];
  readonly botName: string;
  readonly isOn: boolean;
}) {
  if (accounts.length === 0) {
    return isOn ? (
      <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center">
        Now write any message to {botName} in Telegram. The bot tells you your number, and it
        appears here.
      </p>
    ) : null;
  }
  return (
    <div className="space-y-2">
      <h3 className="font-medium">Who may answer</h3>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {accounts.map((account) => (
          <AccountRow key={account.accountId} {...account} />
        ))}
      </ul>
      <p className="text-muted-foreground">
        Allow only the number that the bot told you. Anybody can choose the name of their account.
        An allowed account reads your questions and results, and can let an agent run a command on
        this computer.
      </p>
    </div>
  );
}
