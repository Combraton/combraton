import { DEFAULT_CLIENT_SETTINGS } from "@combraton-base/contracts/settings";
import type { WorkState } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { render, stubGlobal } from "../../test/render";
import { __setClientSettingsForTests, getClientSettings } from "../hooks/useSettings";
import { TellMe } from "./waitingNoticesAsk";

/**
 * The system's messages, as a browser offers them, with the answer the person gives to it. The
 * setting and the remembered answer start as on a first visit.
 */
function messages(answer: NotificationPermission) {
  localStorage.clear();
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
  const shown: { readonly title: string; readonly body: string | undefined }[] = [];
  const listeners = new Map<string, () => void>();
  let asked = 0;
  class Message {
    static permission: NotificationPermission = "default";
    static requestPermission() {
      asked += 1;
      return Promise.resolve(answer);
    }
    constructor(title: string, options?: NotificationOptions) {
      shown.push({ title, body: options?.body });
    }
    addEventListener(name: string, listener: () => void) {
      listeners.set(name, listener);
    }
  }
  const stub = stubGlobal("Notification", Message);
  return { shown, listeners, asked: () => asked, [Symbol.dispose]: () => stub[Symbol.dispose]() };
}

const question = "Tell me when it needs me";

describe("the question at a run", () => {
  it.each(["running", "needsYou", "paused"] satisfies WorkState[])(
    "stands while the work is %s",
    async (state) => {
      using _messages = messages("granted");
      await using screen = await render(<TellMe state={state} />);
      await expect.element(screen.getByText(question)).toBeVisible();
    },
  );

  it.each(["draft", "drawing", "couldNotDraw", "done", "ended", undefined] as const)(
    "does not stand for work that is %s",
    async (state) => {
      using _messages = messages("granted");
      await using screen = await render(<TellMe state={state} />);
      expect(screen.container.textContent).toBe("");
    },
  );

  it("does not stand when the system's messages are on already", async () => {
    using _messages = messages("granted");
    __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, notificationMode: "notifications" });
    await using screen = await render(<TellMe state="running" />);
    expect(screen.container.textContent).toBe("");
  });

  it("turns the messages on after the system's own question, and is not asked again", async () => {
    using system = messages("granted");
    await using screen = await render(<TellMe state="running" />);
    await screen.getByRole("button", { name: "Yes" }).click();

    await expect.element(screen.getByText(question)).not.toBeInTheDocument();
    expect(system.asked()).toBe(1);
    expect(getClientSettings().notificationMode).toBe("notifications");
    await using again = await render(<TellMe state="running" />);
    expect(again.container.textContent).toBe("");
  });

  it("keeps the sound of a person who has it on", async () => {
    using _messages = messages("granted");
    __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, notificationMode: "sound" });
    await using screen = await render(<TellMe state="running" />);
    await screen.getByRole("button", { name: "Yes" }).click();
    await expect.element(screen.getByText(question)).not.toBeInTheDocument();
    expect(getClientSettings().notificationMode).toBe("notifications-and-sound");
  });

  it("remembers No, and asks the system nothing", async () => {
    using system = messages("granted");
    await using screen = await render(<TellMe state="running" />);
    await screen.getByRole("button", { name: "No" }).click();

    await expect.element(screen.getByText(question)).not.toBeInTheDocument();
    expect(system.asked()).toBe(0);
    expect(getClientSettings().notificationMode).toBe("off");
    await using again = await render(<TellMe state="needsYou" />);
    expect(again.container.textContent).toBe("");
  });

  it("says where to change it when the browser does not allow it", async () => {
    using _messages = messages("denied");
    await using screen = await render(<TellMe state="running" />);
    await screen.getByRole("button", { name: "Yes" }).click();

    await expect
      .element(
        screen.getByText(
          "Your browser does not allow it. Allow it in the browser's settings for this page, then turn it on in Settings, General.",
        ),
      )
      .toBeVisible();
    expect(getClientSettings().notificationMode).toBe("off");
    await screen.getByRole("button", { name: "Close" }).click();
    expect(screen.container.textContent).toBe("");
  });

  it("sends one message in the app, and says where to allow it until that message shows", async () => {
    using system = messages("granted");
    using _app = stubGlobal("desktopBridge", {});
    await using screen = await render(<TellMe state="running" />);
    await screen.getByRole("button", { name: "Yes" }).click();

    const where = screen.getByText(
      "If no message appeared, allow Combraton in System Settings, Notifications.",
    );
    await expect.element(where).toBeVisible();
    expect(system.shown).toEqual([
      { title: "Combraton", body: "You will be told here when a workflow needs you." },
    ]);
    system.listeners.get("show")?.();
    await expect.element(where).not.toBeInTheDocument();
  });

  it("says nothing and remembers nothing when the browser's question is only closed", async () => {
    using system = messages("default");
    await using screen = await render(<TellMe state="running" />);
    await screen.getByRole("button", { name: "Yes" }).click();

    await expect.poll(system.asked).toBe(1);
    await expect.element(screen.getByText(question)).toBeVisible();
    expect(screen.container.textContent).not.toContain("does not allow");
    expect(getClientSettings().notificationMode).toBe("off");
    await using again = await render(<TellMe state="running" />);
    expect(again.container.textContent).toContain(question);
  });

  it("says the question with each of its two buttons", async () => {
    using _messages = messages("granted");
    await using screen = await render(<TellMe state="running" />);
    for (const name of ["Yes", "No"]) {
      await expect
        .element(screen.getByRole("button", { name }))
        .toHaveAccessibleDescription(question);
    }
  });
});
