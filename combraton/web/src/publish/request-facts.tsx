// What leaves this computer with a pull request, and where it goes, in words.
import { listed, showCommand, showSentence } from "@combraton/drawing";
import type { ToPullRequest } from "@combraton/drawing/views";

import { counted } from "../receipt/words.ts";
import { Code } from "./branch-facts.tsx";

function Account({ account }: Pick<ToPullRequest, "account">) {
  if (account === null) {
    return (
      <>
        It happens under the account that you are signed in with there. Nobody could tell its name.
      </>
    );
  }
  return (
    <>
      It happens under the account <Code>{account}</Code>.
    </>
  );
}

/** The places, the branches and the account. */
export function Where({ found }: { readonly found: ToPullRequest }) {
  const { branch, commits, files, into, moreCommits, pushedTo, repository } = found;
  const own = commits.length + moreCommits;
  return (
    <p className="text-sm">
      <strong className="font-semibold">This leaves your computer.</strong> The branch{" "}
      <Code>{branch}</Code> with {counted(files.length, "changed file")}
      {own === 0 ? "" : ` and ${counted(own, "earlier commit")} of this project`} goes to{" "}
      <Code>{pushedTo ?? repository}</Code>. A pull request{" "}
      {pushedTo === null ? (
        "there"
      ) : (
        <>
          in <Code>{repository}</Code>
        </>
      )}{" "}
      asks to put it into <Code>{into}</Code>. <Account account={found.account} />
    </p>
  );
}

/** Commits that the remote does not have yet, so they go along with the branch. */
export function Commits({ commits, moreCommits }: Pick<ToPullRequest, "commits" | "moreCommits">) {
  if (commits.length === 0) return null;
  return (
    <section aria-label="Earlier commits" className="rounded-lg border px-3 py-2 text-sm">
      <p className="font-medium">
        {commits.length + moreCommits === 1
          ? "This earlier commit is not there yet, so it goes along"
          : "These earlier commits are not there yet, so they go along"}
      </p>
      <ul className="mt-1 list-disc pl-5">
        {commits.map(({ title, by }, at) => (
          // Two commits can have the same title.
          // oxlint-disable-next-line react/no-array-index-key -- the list never changes
          <li key={at} className="break-words">
            {showSentence(title)} <span className="text-muted-foreground">{showSentence(by)}</span>
          </li>
        ))}
        {moreCommits === 0 ? null : <li>and {moreCommits} more</li>}
      </ul>
    </section>
  );
}

/** What git runs here before it sends, or that it does not run it. */
export function Hooks({ hooks }: Pick<ToPullRequest, "hooks">) {
  if (hooks === null) return null;
  const names = listed(
    [...hooks.files, ...hooks.commands.map(({ name }) => name)].map(showSentence),
  );
  if (!hooks.run) {
    return (
      <p className="text-sm">
        The push hooks of this project ({names}) do not run, because they lie among its files, where
        an agent can change them.
      </p>
    );
  }
  return (
    <div className="text-sm">
      <p>Before it sends, git runs the push hooks of this project on your computer: {names}.</p>
      {hooks.commands.map(({ name, command }) => (
        <code key={name} className="mt-1 block font-mono text-xs wrap-anywhere whitespace-pre-wrap">
          $ {showCommand(command)}
        </code>
      ))}
    </div>
  );
}

/** Whose commit it is, and what it says. */
export function OwnCommit({
  found: { by, message },
  title,
}: {
  readonly found: ToPullRequest;
  readonly title: string;
}) {
  return (
    <p className="text-sm">
      Its commit is by {showSentence(by)}.{" "}
      {message === null || message === title ? (
        "It says the title above."
      ) : (
        <>
          You made it before, and it says:{" "}
          <span className="whitespace-pre-line">
            “{message.split("\n").map(showSentence).join("\n")}”
          </span>
        </>
      )}
    </p>
  );
}
