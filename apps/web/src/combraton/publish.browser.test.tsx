// "Keep as a branch" and "Open a pull request" in a real browser: nothing is made or sent before the
// person said yes, and only what they saw.
import type { ToPullRequest } from "@combraton/drawing/views";
import { outcomeUnknown } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

// All the words in a part of the page.
const textOf = (part: { readonly element: () => Element }) => part.element().textContent;

const receipt = { page: "receipt" } as const;
const pullRequest = { url: "https://github.com/fernpost/shop/pull/42", number: 42 };

type Screen = Awaited<ReturnType<ReturnType<typeof liveExample>["show"]>>;

const press = async (screen: Screen, name: string) => {
  await screen.getByRole("button", { name, exact: true }).click();
  return screen.getByRole("dialog", { name });
};

/** An example whose two calls are kept, and answered with `answer`. */
const watching = (name: string, answer: { keep?: "taken" | "kept"; lost?: boolean } = {}) => {
  const asked: unknown[] = [];
  let isThere = false;
  const live = liveExample(name, (base) => ({
    keepBranch: async (input) => {
      asked.push(input);
      if (input.branch === "main") return { result: "taken" };
      return { result: "kept", branch: input.branch };
    },
    openPullRequest: async (input) => {
      asked.push(input);
      isThere = true;
      if (answer.lost) throw outcomeUnknown();
      return { result: "opened", pullRequest, isNew: true };
    },
    toPullRequest: async (input): Promise<ToPullRequest> => ({
      ...(await base.toPullRequest(input)),
      ...(isThere ? { existing: pullRequest } : {}),
    }),
  }));
  return { ...live, asked };
};

describe("Keep as a branch", () => {
  it("makes it only after the question, and never over a branch that is there", async () => {
    const live = watching("done");
    await using screen = await live.show(receipt);
    const dialog = await press(screen, "Keep as a branch");
    await expect
      .element(dialog.getByText(/5 changed files goes into your repository/))
      .toBeVisible();
    const name = dialog.getByLabelText("Name of the branch");
    await expect.element(name).toHaveValue("combraton/retry-failed-pickup-messages");
    const keep = dialog.getByRole("button", { name: "Keep as a branch" });
    await name.fill("main");
    expect(live.asked).toEqual([]);
    await keep.click();
    await expect.poll(() => textOf(dialog.getByRole("alert"))).toMatch(/It was not touched/);
    await expect.element(name).toHaveFocus();
    await expect.element(keep).toBeDisabled();
    await name.fill("retries");
    await keep.click();
    await expect
      .element(dialog.getByText(/^The branch retries is in your repository/))
      .toBeVisible();
    const input = { runId: "done-run-1", seen: "seen", message: "Retry failed pickup messages" };
    expect(live.asked).toEqual([
      { ...input, branch: "main" },
      { ...input, branch: "retries" },
    ]);
  });

  it("is off as soon as the run goes on, until the person looks again", async () => {
    const live = watching("done");
    await using screen = await live.show(receipt);
    const dialog = await press(screen, "Keep as a branch");
    const keep = dialog.getByRole("button", { name: "Keep as a branch" });
    await expect.element(keep).toBeEnabled();
    live.change((run) => ({ ...run, endedAt: "2026-12-24T11:00:00.000Z" }));
    await expect.element(keep).toBeDisabled();
    await dialog.getByRole("button", { name: "Look again" }).click();
    await expect.element(keep).toBeEnabled();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    expect(live.asked).toEqual([]);
  });
});

describe("Open a pull request", () => {
  it("waits for the tick about uncommitted lines, and sends the words as the person left them", async () => {
    const live = watching("request-much");
    await using screen = await live.show(receipt);
    const dialog = await press(screen, "Open a pull request");
    const open = dialog.getByRole("button", { name: "Open the pull request" });
    await expect.element(dialog.getByText(/^Try another colour for the header/)).toBeVisible();
    await expect.element(open).toBeDisabled();
    await dialog.getByLabelText("Title").fill("Try again later");
    const body = dialog.getByRole("textbox", { name: "Description" });
    await expect.element(body).toHaveValue(expect.stringContaining("### Not proved"));
    await body.fill("See /Users/mira/fernpost");
    await expect
      .element(dialog.getByText("They seem to hold a path of this computer."))
      .toBeInTheDocument();
    await body.fill("What it does");
    await expect.element(open).toBeDisabled();
    await dialog.getByRole("checkbox").click();
    expect(live.asked).toEqual([]);
    await open.click();
    await expect.element(dialog.getByText("Pull request #42 is open.")).toBeVisible();
    await expect
      .element(dialog.getByRole("link", { name: pullRequest.url }))
      .toHaveAttribute("href", pullRequest.url);
    expect(live.asked).toEqual([
      {
        runId: "request-much-run-1",
        seen: "seen",
        title: "Try again later",
        body: "What it does",
        uncommittedToo: true,
      },
    ]);
  });

  it("looks again when the answer is lost, and leads to the one that is there", async () => {
    const live = watching("done", { lost: true });
    await using screen = await live.show(receipt);
    const dialog = await press(screen, "Open a pull request");
    await dialog.getByRole("button", { name: "Open the pull request" }).click();
    await expect
      .element(dialog.getByText(/There is a pull request for this already, #42/))
      .toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Open the pull request" }))
      .not.toBeInTheDocument();
    expect(live.asked).toHaveLength(1);
  });

  it("says why there is none to open, and what to do", async () => {
    await using screen = await liveExample("request-nowhere").show(receipt);
    const dialog = await press(screen, "Open a pull request");
    await expect
      .poll(() => textOf(dialog.getByRole("alert")))
      .toMatch(/has no remote.*git remote add/);
    await expect
      .element(dialog.getByRole("button", { name: "Open the pull request" }))
      .not.toBeInTheDocument();
  });
});

describe("words that were typed", () => {
  it("stay when a question is closed and opened again, and the tick does not", async () => {
    const live = watching("request-much");
    await using screen = await live.show(receipt);
    const request = await press(screen, "Open a pull request");
    await request.getByLabelText("Title").fill("Try again later");
    await request.getByRole("checkbox").click();
    await userEvent.keyboard("{Escape}");
    await expect.element(request).not.toBeInTheDocument();

    const keep = await press(screen, "Keep as a branch");
    await keep.getByLabelText("What its commit says").fill("My own words");
    await keep.getByRole("button", { name: "Close" }).click();
    await expect.element(keep).not.toBeInTheDocument();

    const branch = await press(screen, "Branch from a step");
    await branch.getByRole("textbox", { name: "What should be different?" }).fill("No table");
    await branch.getByRole("button", { name: "Cancel" }).click();

    await press(screen, "Open a pull request");
    await expect.element(request.getByLabelText("Title")).toHaveValue("Try again later");
    // What they left alone is still made from the receipt.
    await expect
      .element(request.getByRole("textbox", { name: "Description" }))
      .toHaveValue(expect.stringContaining("### Not proved"));
    await expect.element(request.getByRole("checkbox")).not.toBeChecked();
    await request.getByRole("button", { name: "Close" }).click();
    await press(screen, "Keep as a branch");
    await expect.element(keep.getByLabelText("What its commit says")).toHaveValue("My own words");
    await userEvent.keyboard("{Escape}");
    await press(screen, "Branch from a step");
    await expect
      .element(branch.getByRole("textbox", { name: "What should be different?" }))
      .toHaveValue("No table");
    expect(live.asked).toEqual([]);
  });

  it("stand beside all that may go along", async () => {
    await using screen = await watching("request-much").show(receipt);
    const dialog = await press(screen, "Open a pull request");
    const commits = dialog.getByRole("region", { name: "Earlier commits" });
    await expect.element(commits.getByText(/^These may go along too/)).toBeInTheDocument();
    await expect.element(commits.getByText(/^Take the test keys out/)).toBeInTheDocument();
    await expect.element(commits.getByText(/its whole message, and the name/)).toBeInTheDocument();
    await expect.element(dialog.getByText(/This one is not signed/)).toBeInTheDocument();
    await expect.element(dialog.getByText(/an agent copied something of them/)).toBeInTheDocument();
  });

  it('say "more" only after a commit that surely goes along', async () => {
    const live = liveExample("done", (base) => ({
      toPullRequest: async (input) => ({
        ...(await base.toPullRequest(input)),
        commits: [],
        moreCommits: 0,
        unsure: [{ title: "Take the test keys out", by: "Mira Sommer" }],
      }),
    }));
    await using screen = await live.show(receipt);
    const dialog = await press(screen, "Open a pull request");
    await expect
      .poll(() => textOf(dialog))
      .toContain("with 5 changed files, and perhaps 1 earlier commit, goes to");
  });
});
