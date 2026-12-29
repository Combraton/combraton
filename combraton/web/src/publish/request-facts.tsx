// What leaves this computer with a pull request, and where it goes, in words.
import { listed, showCommand, showSentence } from "@combraton/drawing";
import type { ToPullRequest } from "@combraton/drawing/views";

import { CommandText } from "../parts/command-text.tsx";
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
  const unsure = found.unsure.length + found.moreUnsure;
  return (
    <p className="text-sm wrap-anywhere">
      <strong className="font-semibold">This leaves your computer.</strong> The branch{" "}
      <Code>{branch}</Code> with {counted(files.length, "changed file")}
      {own === 0 ? "" : ` and ${counted(own, "earlier commit")} of this project`}
      {unsure === 0
        ? ""
        : `, and perhaps ${counted(unsure, "earlier commit")}${own === 0 ? "" : " more"},`}{" "}
      goes to <Code>{pushedTo ?? repository}</Code>. A pull request{" "}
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

function CommitList({
  title,
  commits,
  more,
}: {
  readonly title: string;
  readonly commits: ToPullRequest["commits"];
  readonly more: number;
}) {
  if (commits.length === 0) return null;
  return (
    <>
      <p className="font-medium">{title}</p>
      <ul aria-label={title} className="mt-1 mb-2 list-disc pl-5">
        {commits.map((commit, at) => (
          // Two commits can have the same title.
          // oxlint-disable-next-line react/no-array-index-key -- the list never changes
          <li key={at} className="break-words">
            {showSentence(commit.title)}{" "}
            <span className="text-muted-foreground">{showSentence(commit.by)}</span>
          </li>
        ))}
        {more === 0 ? null : <li>and {more} more</li>}
      </ul>
    </>
  );
}

/** Commits that go along with the branch: those that are not there yet, and those that may not be. */
export function Commits({
  found: { commits, moreCommits, unsure, moreUnsure },
}: {
  readonly found: ToPullRequest;
}) {
  if (commits.length + unsure.length === 0) return null;
  return (
    <section aria-label="Earlier commits" className="rounded-lg border px-3 py-2 text-sm">
      <CommitList
        title={
          commits.length + moreCommits === 1
            ? "This earlier commit is not there yet, so it goes along"
            : "These earlier commits are not there yet, so they go along"
        }
        commits={commits}
        more={moreCommits}
      />
      <CommitList
        title="These may go along too. The other side has changed, and the app could not look whether it still has them"
        commits={unsure}
        more={moreUnsure}
      />
      <p className="text-muted-foreground">
        With a commit go its files, its whole message, and the name and mail address in it.
      </p>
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
          $ <CommandText>{showCommand(command)}</CommandText>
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
    <p className="text-sm wrap-anywhere">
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
