// What an agent wants to be allowed, all of it, and the buttons that allow it.
import { forThisRun, ifAllowed, inFolder, showCommand, showSigns } from "@combraton/drawing";
import type { OpenRequest, RequestAnswer } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import { CommandText } from "../parts/command-text.tsx";
import type { Sending } from "../use-send.ts";
import { Numbered } from "./answer-buttons.tsx";

type Permission = Extract<OpenRequest, { readonly kind: "permission" }>;

// What the agent wants to do, all of it, above the buttons that allow it.
function Wanted({ request }: { readonly request: Permission }) {
  const more = request.mayAlso ?? [];
  return (
    <>
      <div className="flex flex-col gap-0.5 rounded-lg border bg-muted px-2.5 py-2 text-xs">
        <pre className="font-mono wrap-anywhere whitespace-pre-wrap">
          <CommandText>{showCommand(request.detail)}</CommandText>
        </pre>
        {request.folder === undefined ? null : (
          <span className="wrap-anywhere text-muted-foreground">{inFolder(request.folder)}</span>
        )}
      </div>
      {more.length === 0 ? null : (
        <div className="text-[0.8125rem] wrap-anywhere">
          <p className="font-semibold">{ifAllowed}</p>
          <ul className="list-disc pl-4.5">
            {more.map((one) => (
              <li key={one}>{showSigns(one)}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

// The number of an answer is the same everywhere. So the one that allows most stands last.
const permits = [
  ["allow", "Allow once"],
  ["refuse", "Don't allow"],
  ["allowForRun", "Allow for this run"],
] as const;

/** The command and its buttons. A card has no room to say what "for this run" means. */
export function PermissionButtons({
  request,
  onCard,
  sending,
  answer,
  children,
}: {
  readonly request: Permission;
  readonly onCard: boolean;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => Promise<boolean>;
  /** What stands between the command and the buttons. */
  readonly children: ReactNode;
}) {
  const forRun = !onCard && request.canAllowForRun === true;
  return (
    <div className="flex flex-col gap-2">
      <Wanted request={request} />
      {children}
      <div className="flex flex-wrap gap-1.5">
        {permits.slice(0, forRun ? 3 : 2).map(([kind, label], index) => (
          <Button
            key={kind}
            size="small"
            look={kind === "allow" ? "main" : "normal"}
            data-answer={index + 1}
            aria-keyshortcuts={String(index + 1)}
            disabled={sending.off}
            onClick={() => void answer({ kind })}
          >
            <Numbered number={index + 1} onMain={kind === "allow"} />
            {label}
          </Button>
        ))}
      </div>
      {forRun ? (
        <p className="text-xs text-muted-foreground">
          {forThisRun} It is not asked again when a script that it starts was changed.
        </p>
      ) : null}
    </div>
  );
}
