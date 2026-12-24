import type { TelegramView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { type Calls, CallsContext } from "../calls.ts";
import { TelegramScreen } from "./telegram-settings.tsx";

const never = () => new Promise<never>(() => undefined);
// The screen only takes these three. The rest of the calls is not there on purpose.
const calls = {
  connectTelegram: never,
  allowTelegramAccount: never,
  disconnectTelegram: never,
} as unknown as Calls;

const off: TelegramView = { state: "off", botName: null, problem: null, accounts: [] };
const on: TelegramView = { ...off, state: "on", botName: "my_helper_bot" };
const ada = { accountId: "1111111", name: "Ada Test (@ada)", allowed: false };

const show = (view: TelegramView) =>
  renderToStaticMarkup(
    <CallsContext value={calls}>
      <TelegramScreen state={view} problem={null} />
    </CallsContext>,
  );

describe("the Telegram page", () => {
  it("explains in three steps how to connect, and hides the key while it is typed", () => {
    const page = show(off);
    expect(page.match(/<li /g)).toHaveLength(3);
    expect(page).toContain("@BotFather");
    expect(page).toContain("All messages go through Telegram");
    expect(page).toContain('type="password"');
    expect(page).toContain('autoComplete="off"');
    expect(page).not.toContain("Disconnect");
  });

  it("asks for the first message when nobody has written yet", () => {
    const page = show(on);
    expect(page).toContain("Connected to @my_helper_bot");
    expect(page).toContain("Now write any message to @my_helper_bot in Telegram.");
    expect(page).not.toContain('type="password"');
  });

  it("shows who asks, with a name and a number, and what allowing means", () => {
    const page = show({ ...on, accounts: [ada] });
    expect(page).toContain("Ada Test (@ada)");
    expect(page).toContain("Number 1111111");
    expect(page).toContain("Allow only the number that the bot told you.");
    expect(page).toContain('aria-label="Allow number 1111111"');
    expect(page).toContain(">Allow</button>");
    expect(page).toContain("let an agent run a command on this computer");
    const allowed = show({ ...on, accounts: [{ ...ada, allowed: true }] });
    expect(allowed).toContain(">Stop allowing</button>");
  });

  it("takes a new key when the old one is refused, and keeps the accounts in sight", () => {
    const problem = "Telegram does not know the key of your bot any more.";
    const page = show({ ...on, state: "refused", problem, accounts: [ada] });
    expect(page).toContain("Not connected to @my_helper_bot");
    expect(page).toContain(problem);
    expect(page).toContain('type="password"');
    expect(page).toContain("Ada Test (@ada)");
  });

  it("asks for nothing while Telegram does not answer, because it goes on by itself", () => {
    const problem = "Telegram cannot be reached. Combraton tries again by itself.";
    const page = show({ ...on, state: "noAnswer", problem });
    expect(page).toContain(problem);
    expect(page).not.toContain('type="password"');
    expect(page).not.toContain("Now write any message");
  });
});
