// The line at which a round begins, when the first question to the server did not come through.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { RegistryContext } from "@effect/atom-react";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { environmentPresentations } from "../state/presentation";
import { callsFor } from "./calls";
import { RoundLine, RoundsOfChat } from "./RoundLine";

const environmentId = EnvironmentId.make("lost");
const chatId = "agent-failed-chat-build";
const reasons = [{ by: "check", name: "Notification tests", why: "npm test" }];

it("asks again when the connection is back", async () => {
  let isBack = false;
  Object.assign(callsFor(environmentId), callsOf("agent-failed"), {
    chatRounds: () =>
      isBack
        ? Promise.resolve({ rounds: [{ messageId: "second", round: 2, reasons }] })
        : Promise.reject(new Error("lost")),
  });
  const phase = environmentPresentations.connectionPhaseAtom(environmentId);
  const registry = AtomRegistry.make({ initialValues: [[phase, "reconnecting"]] });
  await using screen = await render(
    <RegistryContext value={registry}>
      <RoundsOfChat isWhole threadRef={scopeThreadRef(environmentId, ThreadId.make(chatId))}>
        <p>The chat</p>
        <RoundLine messageId="second" />
      </RoundsOfChat>
    </RegistryContext>,
  );
  await expect.element(screen.getByText("The chat")).toBeVisible();
  const line = screen.getByText("Round 2, sent back because this failed: npm test");
  await expect.element(line).not.toBeInTheDocument();
  isBack = true;
  registry.ensureNode(phase).setInitialValue("connected");
  await expect.element(line).toBeVisible();
});
