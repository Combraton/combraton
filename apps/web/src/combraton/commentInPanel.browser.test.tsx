// A comment that the person began in the panel of a step, through all that can happen there.
import "../index.css";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { RunView } from "@combraton/drawing/views";
import { RegistryContext } from "@effect/atom-react";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { environmentThreadShells } from "../state/threads";
import { makeThreadFixture } from "../test-fixtures";
import LineComments from "./LineComments";
import { asksBeforeClose, files } from "./lineCommentsExample";
import { liveExample } from "./liveExample";
import { registryWith } from "./sidebarExample";

const here = EnvironmentId.make("panel");
const chatId = ThreadId.make("agent-failed-chat-build");
const inRound =
  (round: number, state: "working" | "done") =>
  (run: RunView): RunView => ({
    ...run,
    steps: run.steps.map((step) => (step.stepId === "build" ? { ...step, round, state } : step)),
  });

it("keeps the words of a comment through the tabs, the way back, a failed answer and a new round", async () => {
  const server = { fails: false, changed: files, round: 1 };
  const thread = makeThreadFixture({ environmentId: here, id: chatId });
  const registry = registryWith((seed) => [
    seed(environmentThreadShells.threadShellAtom(scopeThreadRef(here, chatId)), thread),
  ]);
  const { show, change } = liveExample(
    "agent-failed",
    (base) => ({
      stepDetails: async (input) => {
        if (server.fails) throw new Error("The server is not there.");
        const { round, changed: changedFiles } = server;
        return { ...(await base.stepDetails(input)), round, changedFiles };
      },
    }),
    {
      host: { LineComments: (props) => <LineComments environmentId={here} {...props} /> },
      around: (page) => <RegistryContext value={registry}>{page}</RegistryContext>,
    },
  );
  await using screen = await show({ stepId: "build" });
  const changes = screen.getByRole("button", { name: /^Changes/ });
  await changes.click();
  await screen.getByText("new line").click();
  const field = screen.getByRole("textbox", { name: /^Comment on/ });
  await userEvent.fill(field, "Say why.");

  await screen.getByRole("button", { name: "Given", exact: true }).click();
  await expect.element(field).not.toBeInTheDocument();
  expect(asksBeforeClose()).toBe(true);
  await changes.click();
  await expect.element(field).toHaveValue("Say why.");

  await screen.getByRole("button", { name: "Back to the whole workflow" }).click();
  await expect.element(field).not.toBeInTheDocument();
  expect(asksBeforeClose()).toBe(true);
  await screen
    .getByRole("button", { name: /Build the retry queue/ })
    .first()
    .click();
  await changes.click();
  await expect.element(field).toHaveValue("Say why.");

  const box = screen.getByRole("region", { name: /^Your comment on src\/queue\.ts/ });
  server.fails = true;
  change(inRound(1, "working"));
  // The lines from before stay under the problem, and the comment stays on its line.
  await expect.element(screen.getByRole("alert")).toBeVisible();
  await expect.element(field).toHaveValue("Say why.");
  Object.assign(server, { fails: false, changed: [], round: 2 });
  change(inRound(2, "working"));
  await expect.element(screen.getByText("This step has changed no files yet.")).toBeVisible();
  await expect.element(box.getByRole("textbox")).toHaveValue("Say why.");
  server.changed = files;
  change(inRound(2, "done"));
  await expect.element(box).not.toBeInTheDocument();
  await expect.element(field).toHaveValue("Say why.");
  await screen.getByRole("button", { name: "Cancel" }).click();
  expect(asksBeforeClose()).toBe(false);
});
